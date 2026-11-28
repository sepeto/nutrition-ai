// Chat: historial, envío de mensajes (texto + fotos) con respuesta en streaming, y decisión sobre aprendizajes.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { LEARNED_RULES_DIR, runChatTurn, type TurnPhoto } from '@nutrition/harness';
import { chat, isSupportedImage, learning, usage, type ImageStorage } from '@nutrition/services';
import type { ChatStreamEvent } from '@nutrition/shared';
import { openSse } from '../lib/sse';

export async function chatRoutes(app: FastifyInstance, opts: { storage: ImageStorage }) {
  const { storage } = opts;

  app.get('/api/chat/messages', async (req) => chat.listMessages(req.user.id));

  /**
   * multipart/form-data: campo `text` y hasta 4 ficheros `photos`.
   * Responde con SSE: status* → artifact* → done | error  (ver ChatStreamEvent).
   */
  app.post('/api/chat', async (req, reply) => {
    const user = req.user;
    let text = '';
    const photos: TurnPhoto[] = [];
    const attachments: { path: string; mediaType: string }[] = [];
    let photoBytes = 0;
    // Primero se leen y validan TODAS las fotos; solo si todas valen se guardan. Antes, con una buena y otra no
    // admitida, la buena quedaba en el almacén huérfana (sin mensaje que la usara).
    const received: { data: Buffer; mediaType: string }[] = [];
    for await (const part of req.parts()) {
      if (part.type === 'field' && part.fieldname === 'text') text = String(part.value).slice(0, 4000);
      if (part.type === 'file') {
        if (!isSupportedImage(part.mimetype)) {
          req.log.warn({ mediaType: part.mimetype, file: part.filename, validBefore: received.length }, 'foto rechazada: formato no admitido');
          return reply.code(400).send({ error: `Formato no admitido: ${part.mimetype}. Usa JPEG, PNG o WebP.` });
        }
        const data = await part.toBuffer();
        photoBytes += data.length;
        received.push({ data, mediaType: part.mimetype });
      }
    }
    if (!text.trim() && !received.length) return reply.code(400).send({ error: 'Mensaje vacío' });
    // Tope de gasto por persona y día: se comprueba antes de guardar nada ni de llamar a ningún modelo.
    const budget = await usage.budgetStatus(user.id, user.timezone);
    if (budget.blocked) {
      req.log.warn({ spentUsd: Number(budget.spentUsd.toFixed(3)), limitUsd: budget.limitUsd }, 'mensaje rechazado: tope de gasto diario alcanzado');
      return reply.code(429).send({ error: 'Has llegado al límite de uso de hoy. Mañana a partir de las 7:00 vuelve a estar disponible; lo que ya has registrado sigue guardado y puedes corregirlo desde el panel.' });
    }
    for (const { data, mediaType } of received) {
      const key = await storage.save(data, mediaType);
      photos.push({ key, absPath: await storage.localPath(key) });
      attachments.push({ path: key, mediaType });
    }
    req.log.info({ chars: text.length, photos: photos.length, photoKb: Math.round(photoBytes / 1024) }, 'mensaje recibido');

    const history = await chat.listMessages(user.id, 12);
    // Fotos de mensajes del usuario de los últimos 10 min: el agente puede volver a abrirlas si se refiere a
    // ellas ("la de antes era la mitad"). Antes solo veía "[adjuntó foto]" y no podía mirarlas.
    const recentPhotos: (TurnPhoto & { minutesAgo: number })[] = [];
    for (const m of history) {
      const minutesAgo = Math.round((Date.now() - new Date(m.createdAt).getTime()) / 60_000);
      if (m.role !== 'USER' || minutesAgo > 10) continue;
      for (const url of m.photoUrls) {
        const key = url.replace(/^\/api\/uploads\//, '');
        try { recentPhotos.push({ key, absPath: await storage.localPath(key), minutesAgo }); } catch { /* foto ya no disponible */ }
      }
    }
    await chat.saveMessage(user.id, { role: 'USER', text, attachments });

    const sse = openSse(reply);
    const send = (e: ChatStreamEvent) => sse.send(e);
    const started = Date.now();
    // Si el móvil corta la conexión (pantalla bloqueada, cambio de red, app en segundo plano) el turno SIGUE y se guarda;
    // la web lo recupera al volver. Se deja constancia para no confundirlo con un fallo del servidor.
    let finished = false;
    let lastEvent = 'ninguno';
    reply.raw.on('close', () => {
      if (!finished) req.log.warn({ afterMs: Date.now() - started, lastEvent }, 'el navegador cortó la conexión a mitad del turno (el turno sigue y se guarda)');
    });
    try {
      const turn = await runChatTurn({
        userId: user.id, text, photos, history, recentPhotos,
        // Pasada la mitad del tope diario no se lanzan jueces para este usuario: lo que queda es para registrar.
        ...(budget.saving ? { overrides: { judges: false } } : {}),
        onStatus: (agent, status) => {
          lastEvent = `${agent}: ${status}`;
          send({ type: 'status', agent, text: status });
        },
        onArtifact: (artifact) => {
          lastEvent = `artefacto ${artifact.type}`;
          send({ type: 'artifact', artifact });
        },
      });
      const message = await chat.saveMessage(user.id, { role: 'ASSISTANT', text: turn.text, artifacts: turn.artifacts, agents: turn.agents, turnId: turn.turnId });
      req.log[turn.ok ? 'info' : 'warn']({ turnId: turn.turnId, ms: Date.now() - started, photos: photos.length, agents: turn.agents.map((a) => a.agent), artifacts: turn.artifacts.map((a) => a.type), ok: turn.ok }, 'turno de chat');
      finished = true;
      send({ type: 'done', message });
    } catch (e) {
      finished = true;
      req.log.error({ err: e instanceof Error ? e.message : String(e), stack: e instanceof Error ? e.stack?.split('\n').slice(0, 6).join(' | ') : undefined, afterMs: Date.now() - started }, 'turno de chat fallido');
      send({ type: 'error', message: 'No he podido responder. Mira los logs en Observabilidad.' });
    } finally {
      sse.close();
    }
  });

  app.get('/api/learnings/:id', async (req) => learning.getLearning(req.user.id, (req.params as { id: string }).id));

  /** El usuario valida o descarta una regla propuesta. Aceptar la escribe en el workspace del agente. */
  app.post('/api/learnings/:id/decision', async (req) => {
    const { accept } = z.object({ accept: z.boolean() }).parse(req.body);
    const user = req.user;
    const result = await learning.decideLearning(user.id, (req.params as { id: string }).id, accept, LEARNED_RULES_DIR, { isAdmin: user.isAdmin });
    req.log.info({ learningId: result.id, status: result.status, scope: result.scope }, 'aprendizaje decidido');
    return result;
  });
}
