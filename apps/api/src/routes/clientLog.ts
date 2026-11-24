// Logs que manda el navegador: errores de JavaScript, cortes de red en el chat, fallos del micrófono…
// Acaban en el mismo sitio que los del servidor (src: 'web'), con el mismo reqId cuando lo hay, para seguir un
// fallo de punta a punta en Monitor → Aplicación.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

const Entry = z.object({
  level: z.enum(['info', 'warn', 'error']).default('info'),
  msg: z.string().min(1).max(300),
  /** Id del mensaje o nota de voz: es el x-request-id con el que el navegador llamó a la API. */
  clientId: z.string().max(64).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  /** Hora del navegador (ms). Útil si el envío se retrasó (sin red, pestaña dormida). */
  at: z.number().optional(),
});
const Body = z.object({ entries: z.array(Entry).min(1).max(20) });

/** Recorta cada valor para que un error gigante no llene el log. */
function clip(data: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data).slice(0, 25)) {
    const s = typeof v === 'string' ? v : JSON.stringify(v);
    out[k] = s && s.length > 1500 ? `${s.slice(0, 1500)}…` : v;
  }
  return out;
}

export async function clientLogRoutes(app: FastifyInstance) {
  app.post('/api/client-log', async (req, reply) => {
    const { entries } = Body.parse(typeof req.body === 'string' ? JSON.parse(req.body) : req.body);
    const ua = String(req.headers['user-agent'] ?? '').slice(0, 200);
    for (const e of entries) {
      const lag = e.at ? Date.now() - e.at : undefined;
      req.log[e.level]({ src: 'web', ua, clientId: e.clientId, lagMs: lag && lag > 5000 ? lag : undefined, ...clip(e.data) }, e.msg);
    }
    return reply.code(204).send();
  });
}
