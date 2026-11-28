// Notas de voz → texto. El texto vuelve a la caja del chat para que el usuario lo revise: aquí no se registra nada.
// Cada nota deja una línea de log con formato, tamaño, duración, volumen y resultado; si sale vacía o falla, el audio
// se guarda 7 días y se puede escuchar desde Monitor → Aplicación (GET /api/logs/voz/<fichero>, solo administradores).
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { DEBUG_FILE_RE, isSupportedAudio, MAX_AUDIO_BYTES, SpeechError, type SpeechToText } from '@nutrition/services';

const AUDIO_MIME: Record<string, string> = { webm: 'audio/webm', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', mp3: 'audio/mpeg', wav: 'audio/wav', bin: 'application/octet-stream' };

export async function speechRoutes(app: FastifyInstance, opts: { stt: SpeechToText; debugDir?: string }) {
  const { stt, debugDir } = opts;

  /** La web solo enseña el micrófono si el servidor tiene la transcripción activa. */
  app.get('/api/transcribe', async () => ({ enabled: stt.enabled }));

  /** multipart/form-data con un fichero `audio` (y opcionalmente `clientMs`: lo que duró la grabación según el móvil). */
  app.post('/api/transcribe', async (req, reply) => {
    if (!stt.enabled) return reply.code(503).send({ error: 'La transcripción de voz no está activada en este servidor' });
    const part = await req.file({ limits: { fileSize: MAX_AUDIO_BYTES, files: 1 } });
    if (!part) return reply.code(400).send({ error: 'Falta el audio' });
    const clientMs = Number((part.fields.clientMs as { value?: string } | undefined)?.value) || undefined;
    if (!isSupportedAudio(part.mimetype)) {
      req.log.warn({ src: 'api', mime: part.mimetype }, 'nota de voz: formato no admitido');
      return reply.code(400).send({ error: `Formato de audio no admitido: ${part.mimetype}` });
    }
    const audio = await part.toBuffer();
    const info = { mime: part.mimetype, bytes: audio.length, clientMs };
    if (part.file.truncated) {
      req.log.warn(info, 'nota de voz: demasiado grande');
      return reply.code(413).send({ error: 'Nota de voz demasiado larga' });
    }
    try {
      const r = await stt.transcribe(audio, part.mimetype);
      const line = { ...info, audioSeconds: Math.round(r.audioSeconds * 10) / 10, ms: r.ms, chars: r.text.length, peakDb: r.peakDb, rmsDb: r.rmsDb, bandDropDb: r.bandDropDb, narrowband: r.narrowband || undefined, voiceFile: r.debugFile };
      if (r.text) req.log.info(line, 'nota de voz');
      else req.log.warn({ ...line, reason: r.reason, rejectedText: r.rejectedText, hint: r.reason === 'silence' ? 'audio casi mudo o vacío: no se pasó al modelo' : r.rejectedText ? 'el modelo devolvió muletillas o inglés: descartado' : r.narrowband ? 'audio en calidad de llamada (Bluetooth): el modelo no reconoció palabras' : 'hay sonido pero el modelo no reconoció palabras' }, 'nota de voz sin texto');
      // `reason` y `narrowband` le sirven a la web para explicar por qué una nota salió vacía.
      return { text: r.text, reason: r.reason, narrowband: r.narrowband, audioSeconds: r.audioSeconds, ms: r.ms };
    } catch (e) {
      const voiceFile = e instanceof SpeechError ? e.debugFile : undefined;
      req.log.error({ ...info, voiceFile, err: e instanceof Error ? e.message : String(e) }, 'nota de voz: fallo al transcribir');
      throw e;
    }
  });

  /** Escuchar una nota problemática. Prefijo /api/logs → solo administradores (ver lib/auth.ts). */
  app.get('/api/logs/voz/:file', async (req, reply) => {
    const { file } = req.params as { file: string };
    if (!debugDir || !DEBUG_FILE_RE.test(file)) return reply.code(404).send({ error: 'No existe' });
    const data = await readFile(path.join(debugDir, file)).catch(() => null);
    if (!data) return reply.code(404).send({ error: 'Ya no existe (se borran a los 7 días)' });
    return reply.header('Content-Type', AUDIO_MIME[path.extname(file).slice(1)] ?? 'application/octet-stream').header('Cache-Control', 'private, no-store').send(data);
  });
}
