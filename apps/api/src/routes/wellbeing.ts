// Suplementos y sueño (`/api/wellbeing`) y avisos al móvil (`/api/push`): suscribir un dispositivo, elegir qué avisos
// se quieren y mandar uno de prueba. Sin LLM: llamadas directas a servicios.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { push, time, wellbeing, type PushSender } from '@nutrition/services';
import { DateSchema, PushSubscriptionInputSchema, ReminderSettingsSchema, SleepInputSchema, SupplementInputSchema } from '@nutrition/shared';

export async function wellbeingRoutes(app: FastifyInstance, opts: { pushSender: PushSender }) {
  const { pushSender } = opts;

  /** Suplementos y sueño de un día (hoy si falta), con la constancia de 7 días. */
  app.get('/api/wellbeing', async (req) => {
    const u = req.user;
    const { date } = z.object({ date: DateSchema.optional() }).parse(req.query);
    return wellbeing.getWellbeing(u.id, date ?? time.today(u.timezone));
  });
  /** Marca o desmarca un suplemento de la lista cerrada en un día. */
  app.put('/api/wellbeing/supplements/:id', async (req) =>
    wellbeing.setSupplement(req.user.id, (req.params as { id: string }).id, SupplementInputSchema.parse(req.body)));
  /** Horas dormidas la noche que acaba ese día (`hours: null` la borra). */
  app.put('/api/wellbeing/sleep', async (req) => {
    const b = SleepInputSchema.parse(req.body);
    return wellbeing.setSleep(req.user.id, b.hours, b.date);
  });

  /** Estado de los avisos: si el servidor puede enviarlos, su clave pública, dispositivos suscritos y configuración. */
  app.get('/api/push', async (req) => push.pushState(req.user.id, pushSender));
  app.post('/api/push/subscribe', async (req, reply) => {
    if (!pushSender.enabled) return reply.code(400).send({ error: 'Los avisos no están configurados en el servidor.' });
    await push.subscribe(req.user.id, PushSubscriptionInputSchema.parse(req.body), req.headers['user-agent']);
    req.log.info('dispositivo suscrito a los avisos');
    return push.pushState(req.user.id, pushSender);
  });
  app.post('/api/push/unsubscribe', async (req) => {
    const { endpoint } = z.object({ endpoint: z.string().url() }).parse(req.body);
    await push.unsubscribe(req.user.id, endpoint);
    return push.pushState(req.user.id, pushSender);
  });
  app.put('/api/push/reminders', async (req) => push.setReminders(req.user.id, ReminderSettingsSchema.parse(req.body)));
  /** Aviso de prueba a todos los dispositivos de la persona. */
  app.post('/api/push/test', async (req, reply) => {
    const delivered = await push.sendToUser(req.user.id, { title: 'Nutrition AI', body: 'Los avisos funcionan en este dispositivo.', url: '/#settings/reminders', tag: 'test' }, pushSender);
    if (!delivered) return reply.code(400).send({ error: 'No hay ningún dispositivo con los avisos activados (o el aviso no pudo entregarse).' });
    return { delivered };
  });
}
