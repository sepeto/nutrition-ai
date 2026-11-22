// Arranque del backend. La web habla con él a través de su propio proxy (/api/*), así que basta con
// escuchar en localhost: la clave de Anthropic y la base de datos nunca quedan expuestas a la red.
import { flushTraces } from '@nutrition/harness';
import { buildApp } from './app';

const app = await buildApp();
const port = Number(process.env.API_PORT ?? 4200);

await app.listen({ port, host: '127.0.0.1' });
if (!process.env.ANTHROPIC_API_KEY && process.env.AGENT_MODE !== 'mock') {
  app.log.warn('ANTHROPIC_API_KEY está vacía: el chat fallará. Rellénala en .env o usa AGENT_MODE=mock.');
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await flushTraces();
    await app.close();
    process.exit(0);
  });
}
