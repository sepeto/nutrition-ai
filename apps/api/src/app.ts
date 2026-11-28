// Construcción de la app Fastify (sin escuchar en ningún puerto: así los tests la usan con `inject`).
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { PROJECT_ROOT, agentMode, setHarnessLogger } from '@nutrition/harness';
import { NotFoundError, auth, createImageStorage, createPushSender, createSpeechToText, voiceDebugDir, type PushSender, type SpeechToText } from '@nutrition/services';
import { setupAuth } from './lib/auth';
import { createLogger } from './lib/logs';
import { agentRoutes } from './routes/agents';
import { chatRoutes } from './routes/chat';
import { clientLogRoutes } from './routes/clientLog';
import { dashboardRoutes } from './routes/dashboard';
import { exerciseRoutes } from './routes/exercise';
import { speechRoutes } from './routes/speech';
import { wellbeingRoutes } from './routes/wellbeing';

/** `stt` y `pushSender` se inyectan en los tests (simulados); en marcha normal salen de STT_DRIVER y de las claves VAPID. */
export async function buildApp(opts: { stt?: SpeechToText; pushSender?: PushSender } = {}) {
  // trustProxy: la API solo escucha en localhost y delante siempre está la web (su proxy pone X-Forwarded-For),
  // así `req.ip` es la IP real del navegador, que es lo que usa el freno de intentos de login.
  // reqId: el navegador manda X-Request-Id (un id por mensaje o nota de voz) y aquí se reutiliza, así sus logs y los del
  // servidor comparten id. Si no viene, uno corto propio.
  const logger = createLogger(PROJECT_ROOT);
  setHarnessLogger(logger);
  const app = Fastify({
    loggerInstance: logger, disableRequestLogging: true, trustProxy: true,
    genReqId: (req) => {
      const h = req.headers['x-request-id'];
      return typeof h === 'string' && /^[\w-]{6,64}$/.test(h) ? h : randomUUID().slice(0, 8);
    },
  });
  const storage = createImageStorage(PROJECT_ROOT);
  const stt = opts.stt ?? createSpeechToText(PROJECT_ROOT);
  const pushSender = opts.pushSender ?? createPushSender();

  await app.register(cors, { origin: true });
  await app.register(multipart, { limits: { fileSize: 12 * 1024 * 1024, files: 4 } });

  // Una línea por petición, salvo los sondeos de la propia interfaz (ruido).
  const QUIET = ['/api/events', '/api/logs', '/api/health', '/api/client-log'];
  app.addHook('onResponse', async (req, reply) => {
    if (QUIET.some((p) => req.url.startsWith(p)) || req.url.startsWith('/api/uploads/')) return;
    req.log.info({ method: req.method, url: req.url, status: reply.statusCode, ms: Math.round(reply.elapsedTime) }, 'http');
  });

  // Errores de negocio → códigos HTTP claros. Lo inesperado → 500 y al log.
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ZodError) return reply.code(400).send({ error: 'Datos no válidos', details: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
    if (err instanceof NotFoundError) return reply.code(404).send({ error: err.message });
    if (err instanceof RangeError) return reply.code(400).send({ error: err.message });
    const e = err as Error & { statusCode?: number };
    if (e.statusCode && e.statusCode < 500) return reply.code(e.statusCode).send({ error: e.message });
    req.log.error({ err: e.message, stack: e.stack, url: req.url }, 'error no controlado');
    return reply.code(500).send({ error: 'Error interno' });
  });

  // Candado: todo /api/* salvo salud y login exige sesión; Modelos y Monitor, además, ser administrador.
  await setupAuth(app as unknown as FastifyInstance); // en la raíz, no con register: así el candado cubre todas las rutas
  void auth.purgeExpiredSessions().catch(() => undefined);

  app.get('/api/health', async () => ({ ok: true, agentMode: agentMode(), hasApiKey: Boolean(process.env.ANTHROPIC_API_KEY) }));

  /** Fotos subidas. La clave es "AAAA-MM/uuid.ext"; el almacén valida que no salga de su carpeta.
   *  Exige sesión (candado). El uuid de 122 bits hace inviable adivinar fotos ajenas. */
  app.get('/api/uploads/*', async (req, reply) => {
    const key = (req.params as { '*': string })['*'];
    const type = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' }[path.extname(key).slice(1)] ?? 'application/octet-stream';
    // Se lee ANTES de tocar las cabeceras: si falla, el 404 sale como JSON y no como "imagen".
    const data = await storage.read(key).catch(() => null);
    if (!data) return reply.code(404).send({ error: 'Imagen no encontrada' });
    return reply.header('Content-Type', type).header('Cache-Control', 'private, max-age=31536000, immutable').send(data);
  });

  await app.register(dashboardRoutes);
  await app.register(exerciseRoutes);
  await app.register(wellbeingRoutes, { pushSender });
  await app.register(chatRoutes, { storage });
  await app.register(agentRoutes);
  await app.register(speechRoutes, { stt, debugDir: voiceDebugDir(PROJECT_ROOT) });
  await app.register(clientLogRoutes);
  return app;
}
