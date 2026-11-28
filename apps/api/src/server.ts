// Arranque del backend. La web habla con él a través de su propio proxy (/api/*), así que basta con
// escuchar en localhost: la clave de Anthropic y la base de datos nunca quedan expuestas a la red.
import { flushTraces } from '@nutrition/harness';
import { createPushSender, reminders } from '@nutrition/services';
import { buildApp } from './app';

const pushSender = createPushSender();
const app = await buildApp({ pushSender });
const port = Number(process.env.API_PORT ?? 4200);

await app.listen({ port, host: '127.0.0.1' });
if (!process.env.ANTHROPIC_API_KEY && process.env.AGENT_MODE !== 'mock') {
  app.log.warn('ANTHROPIC_API_KEY está vacía: el chat fallará. Rellénala en .env o usa AGENT_MODE=mock.');
}

// Avisos al móvil: cada 5 minutos se mira a quién le toca uno (objetivo superado, comida sin apuntar). Sin claves VAPID no hace nada.
if (pushSender.enabled) {
  const tick = () => void reminders.runReminders(pushSender)
    .then((r) => { if (r.sent) app.log.info(r, 'avisos enviados'); })
    .catch((e: unknown) => app.log.warn({ err: e instanceof Error ? e.message : String(e) }, 'pasada de avisos fallida'));
  setInterval(tick, 5 * 60_000).unref();
  setTimeout(tick, 20_000).unref();
} else {
  app.log.info('Avisos al móvil apagados: faltan VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY o VAPID_SUBJECT (npm run push:claves).');
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await flushTraces();
    await app.close();
    process.exit(0);
  });
}
