// Chat: historial, envío de mensajes (texto + fotos) con respuesta en streaming, y decisión sobre aprendizajes.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { LEARNED_RULES_DIR, runChatTurn, type TurnPhoto } from '@nutrition/harness';
import { chat, isSupportedImage, learning, type ImageStorage } from '@nutrition/services';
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
    for await (const part of req.parts()) {
      if (part.type === 'field' && part.fieldname === 'text') text = String(part.value).slice(0, 4000);
      if (part.type === 'file') {
        if (!isSupportedImage(part.mimetype)) return reply.code(400).send({ error: `Formato no admitido: ${part.mimetype}. Usa JPEG, PNG o WebP.` });
        const data = await part.toBuffer();
        photoBytes += data.length;
        const key = await storage.save(data, part.mimetype);
        photos.push({ key, absPath: await storage.localPath(key) });
        attachments.push({ path: key, mediaType: part.mimetype });
      }
    }
    if (!text.trim() && !photos.length) return reply.code(400).send({ error: 'Mensaje vacío' });
    req.log.info({ chars: text.length, photos: photos.length, photoKb: Math.round(photoBytes / 1024) }, 'mensaje recibido');

    const history = await chat.listMessages(user.id, 12);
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
        userId: user.id, text, photos, history,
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
