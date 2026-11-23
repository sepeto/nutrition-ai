// Notas de voz → texto. El texto vuelve a la caja del chat para que el usuario lo revise: aquí no se registra nada.
import type { FastifyInstance } from 'fastify';
import { isSupportedAudio, MAX_AUDIO_BYTES, type SpeechToText } from '@nutrition/services';

export async function speechRoutes(app: FastifyInstance, opts: { stt: SpeechToText }) {
  const { stt } = opts;

  /** La web solo enseña el micrófono si el servidor tiene la transcripción activa. */
  app.get('/api/transcribe', async () => ({ enabled: stt.enabled }));

  /** multipart/form-data con un fichero `audio`. Responde { text, audioSeconds, ms }. */
  app.post('/api/transcribe', async (req, reply) => {
    if (!stt.enabled) return reply.code(503).send({ error: 'La transcripción de voz no está activada en este servidor' });
    const part = await req.file({ limits: { fileSize: MAX_AUDIO_BYTES, files: 1 } });
    if (!part) return reply.code(400).send({ error: 'Falta el audio' });
    if (!isSupportedAudio(part.mimetype)) return reply.code(400).send({ error: `Formato de audio no admitido: ${part.mimetype}` });
    const audio = await part.toBuffer();
    if (part.file.truncated) return reply.code(413).send({ error: 'Nota de voz demasiado larga' });
    const result = await stt.transcribe(audio, part.mimetype);
    req.log.info({ audioSeconds: Math.round(result.audioSeconds * 10) / 10, ms: result.ms, chars: result.text.length }, 'nota de voz');
    return result;
  });
}
