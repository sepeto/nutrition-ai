// Configuración de modelos, eficacia y observabilidad de agentes y de la propia aplicación.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { describeHarness, traceBaseUrl } from '@nutrition/harness';
import { onChange, runs, settings, steps, usage } from '@nutrition/services';
import { DateSchema, MODELS } from '@nutrition/shared';
import { recentLogs } from '../lib/logs';
import { openSse } from '../lib/sse';

export async function agentRoutes(app: FastifyInstance) {
  app.get('/api/settings/models', async () => ({ config: await settings.getModelConfig(), models: MODELS }));
  app.put('/api/settings/models', async (req) => {
    const config = await settings.setModelConfig(req.body);
    req.log.info({ config }, 'configuración de modelos actualizada');
    return { config, models: MODELS };
  });

  app.get('/api/efficacy', async (req) => {
    const { days } = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }).parse(req.query);
    return runs.getEfficacy(days);
  });

  /** Gasto en la API. `days` (por defecto 30) o un rango `from`/`to`; un solo día se devuelve por horas. */
  app.get('/api/usage', async (req) => {
    const q = z.object({ days: z.coerce.number().int().min(1).max(366).optional(), from: DateSchema.optional(), to: DateSchema.optional() }).parse(req.query);
    return usage.getUsage(req.user.timezone, q);
  });

  app.get('/api/runs', async (req) => {
    const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(300).default(80) }).parse(req.query);
    return runs.listRuns({ limit, traceBaseUrl: traceBaseUrl() ?? undefined });
  });

  // Mapa del turno: lista de turnos y, para uno, sus pasos enlazados (agentes, modelo, herramientas, jueces).
  app.get('/api/turns', async (req) => {
    const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(100).default(30) }).parse(req.query);
    return steps.listTurns(limit);
  });

  app.get('/api/turns/:turnId', async (req, reply) => {
    const { turnId } = z.object({ turnId: z.string().min(1).max(100) }).parse(req.params);
    const map = await steps.getTurnMap(turnId, traceBaseUrl() ?? undefined);
    if (!map) return reply.code(404).send({ error: 'Ese turno no existe' });
    return map;
  });

  app.get('/api/harness', async () => describeHarness());

  app.get('/api/logs', async (req) => {
    const q = z.object({ level: z.enum(['debug', 'info', 'warn', 'error']).default('info'), limit: z.coerce.number().int().max(500).default(200) }).parse(req.query);
    return recentLogs({ minLevel: q.level, limit: q.limit });
  });

  /** Canal de cambios: cada escritura en servicios llega aquí y la web refresca los datos afectados. */
  app.get('/api/events', async (_req, reply) => {
    const sse = openSse(reply);
    sse.onClose(onChange((kind) => sse.send({ kind })));
  });
}
