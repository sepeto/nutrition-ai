// Datos del dashboard, correcciones manuales y «lo de siempre» (habituales y repetir). Sin LLM: todo son llamadas directas a servicios.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { maybeRunLearningPass } from '@nutrition/harness';
import { chat, meals, profile, quality, summaries, time, users, usual } from '@nutrition/services';
import { DateSchema, GoalInputSchema, ProfileInputSchema, RepeatMealInputSchema } from '@nutrition/shared';

export async function dashboardRoutes(app: FastifyInstance) {
  /** Tras una corrección manual, el agente de aprendizaje mira si ya hay patrón. En segundo plano. */
  const afterCorrection = (userId: string) => void maybeRunLearningPass(userId).catch((e) => app.log.warn({ err: String(e) }, 'pasada de aprendizaje fallida'));

  app.get('/api/meta', async (req) => {
    const u = req.user;
    return { user: u.name, email: u.email, isAdmin: u.isAdmin, timezone: u.timezone, today: time.today(u.timezone) };
  });

  app.get('/api/day', async (req) => {
    const u = req.user;
    const { date } = z.object({ date: DateSchema.optional() }).parse(req.query);
    return summaries.getDay(u.id, date ?? time.today(u.timezone));
  });

  app.get('/api/range', async (req) => {
    const u = req.user;
    const q = z.object({ end: DateSchema.optional(), days: z.coerce.number().int().min(1).max(366).default(7) }).parse(req.query);
    return summaries.getRange(u.id, q.end ?? time.today(u.timezone), q.days);
  });

  // Calidad de la dieta de los 7 días que terminan en `end` (por defecto hoy): contadores por etiquetas y micronutrientes.
  app.get('/api/quality/week', async (req) => {
    const u = req.user;
    const { end } = z.object({ end: DateSchema.optional() }).parse(req.query);
    return quality.getWeekQuality(u.id, end ?? time.today(u.timezone));
  });

  app.get('/api/goal', async (req) => users.getGoal(req.user.id));
  app.put('/api/goal', async (req) => users.setGoal(req.user.id, GoalInputSchema.parse(req.body)));

  // Ficha del usuario + objetivo vigente + objetivo sugerido (calculado por código).
  app.get('/api/profile', async (req) => {
    const [card, goal, suggested] = await Promise.all([profile.getProfile(req.user.id), users.getGoal(req.user.id), profile.suggestGoal(req.user.id)]);
    return { profile: card, goal, suggested };
  });
  app.put('/api/profile', async (req) => profile.updateProfile(req.user.id, ProfileInputSchema.parse(req.body)));
  app.post('/api/goal/apply-suggested', async (req, reply) => {
    const s = await profile.suggestGoal(req.user.id);
    if (!s.goal) return reply.code(400).send({ error: s.explanation });
    return users.setGoal(req.user.id, s.goal);
  });

  app.get('/api/weights', async (req) => {
    const u = req.user;
    const q = z.object({ days: z.coerce.number().int().min(1).max(366).default(30) }).parse(req.query);
    return users.listWeights(u.id, time.today(u.timezone), q.days);
  });
  app.post('/api/weights', async (req) => {
    const b = z.object({ weightKg: z.number(), date: DateSchema.optional() }).parse(req.body);
    return users.logWeight(req.user.id, b.weightKg, b.date);
  });

  // «Lo de siempre»: comidas y raciones habituales, calculadas del histórico. Ningún modelo interviene.
  app.get('/api/meals/usual', async (req) => usual.usualMeals(req.user.id));
  app.get('/api/meals/usual-portions', async (req) => usual.usualPortions(req.user.id));

  app.get('/api/meals/:id', async (req) => meals.getMeal(req.user.id, (req.params as { id: string }).id));

  /** Repite una comida con un toque. Deja en el chat el par de mensajes, para que siga siendo el diario completo. */
  app.post('/api/meals/:id/repeat', async (req) => {
    const u = req.user;
    const { clientRequestId } = RepeatMealInputSchema.parse(req.body);
    const { meal, created } = await usual.repeatMeal(u.id, (req.params as { id: string }).id, clientRequestId);
    if (created) {
      await chat.saveMessage(u.id, { role: 'USER', text: `Lo de siempre: ${meal.name}` });
      await chat.saveMessage(u.id, { role: 'ASSISTANT', text: `Apuntado: ${meal.name} (${Math.round(meal.totals.kcal)} kcal).`, artifacts: [{ type: 'meal', mealId: meal.id }] });
      req.log.info({ mealId: meal.id, from: (req.params as { id: string }).id }, 'comida repetida sin modelo');
    }
    return meal;
  });

  app.patch('/api/meal-items/:id', async (req) => {
    const u = req.user;
    const { grams } = z.object({ grams: z.number() }).parse(req.body);
    const meal = await meals.updateItemGrams(u.id, (req.params as { id: string }).id, grams, 'DASHBOARD');
    afterCorrection(u.id);
    return meal;
  });
  app.delete('/api/meal-items/:id', async (req) => {
    const u = req.user;
    const meal = await meals.removeItem(u.id, (req.params as { id: string }).id, 'DASHBOARD');
    afterCorrection(u.id);
    return meal;
  });
  app.delete('/api/meals/:id', async (req) => {
    const u = req.user;
    await meals.deleteMeal(u.id, (req.params as { id: string }).id, 'DASHBOARD');
    return { deleted: true };
  });
}
