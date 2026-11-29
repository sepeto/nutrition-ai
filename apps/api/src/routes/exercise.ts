// Sección «Ejercicio»: día, reparto semanal, catálogo, rutina y sesiones. Sin LLM: todo son llamadas directas a
// servicios. (`GET /api/day`, en dashboard.ts, trae además `exercise`, `goalAdjusted` y `energy`.) Confirmar la rutina de hoy deja en el chat el par de mensajes, como «lo de siempre» con las comidas.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { chat, routines, time, workouts } from '@nutrition/services';
import { CatalogEntryInputSchema, DateSchema, LOAD_PERIODS, MUSCLES,ExercisePreviewInputSchema, ManualWorkoutInputSchema, RoutineInputSchema, RoutinePlanInputSchema, UpdateWorkoutEntryInputSchema, type ExerciseDayDTO } from '@nutrition/shared';

export async function exerciseRoutes(app: FastifyInstance) {
  const idOf = (req: { params: unknown }) => (req.params as { id: string }).id;

  /** El ejercicio de un día (kcal, músculos, sesiones) y lo que toca HOY según la rutina, con lo ya hecho. */
  app.get('/api/exercise/day', async (req): Promise<ExerciseDayDTO> => {
    const u = req.user;
    const { date } = z.object({ date: DateSchema.optional() }).parse(req.query);
    const [day, routine, bodyWeight] = await Promise.all([workouts.dayExercise(u.id, date ?? time.today(u.timezone)), routines.routineToday(u.id), workouts.currentBodyWeight(u.id)]);
    return { ...day, routine, bodyWeight };
  });

  /**
   * Reparto por grupo muscular del periodo que acaba en `end` (hoy si falta). `period`: 7d (por defecto), week (semana
   * natural), 30d o month (mes natural). Trae también las series del periodo anterior equivalente.
   */
  app.get('/api/exercise/week', async (req) => {
    const u = req.user;
    const { end, period } = z.object({ end: DateSchema.optional(), period: z.enum(LOAD_PERIODS).default('7d') }).parse(req.query);
    return workouts.weekExercise(u.id, end ?? time.today(u.timezone), period);
  });

  /** Catálogo completo de ejercicios, con sus músculos (para el mapa). */
  app.get('/api/exercise/catalog', async () => workouts.listExercises());

  /** Ejercicios que la persona ya ha hecho (recientes y frecuentes), con su última cantidad. */
  app.get('/api/exercise/recent', async (req) => workouts.recentExercises(req.user.id));

  /** Al tocar un músculo: cuándo se trabajó por última vez y sus ejercicios (los que lo tienen de principal), ya ordenados. */
  app.get('/api/exercise/muscle/:muscle', async (req) => {
    const { muscle } = z.object({ muscle: z.enum(MUSCLES) }).parse(req.params);
    return workouts.muscleFocus(req.user.id, muscle, time.today(req.user.timezone));
  });

  /** Lo que saldría de unas entradas (kcal, músculos, carga) SIN guardar: lo que la web pinta mientras se ajusta. */
  app.post('/api/exercise/preview', async (req) => workouts.previewWorkout(req.user.id, ExercisePreviewInputSchema.parse(req.body)));

  app.get('/api/exercise/routine', async (req) => routines.getRoutine(req.user.id));
  app.put('/api/exercise/routine', async (req) => routines.setRoutine(req.user.id, RoutineInputSchema.parse(req.body)));

  app.delete('/api/exercise/routine', async (req) => routines.deleteRoutine(req.user.id));

  /** Asistente de rutinas: la semana propuesta para las respuestas de la entrevista. Reglas fijas, sin modelo; no guarda nada. */
  app.post('/api/exercise/routine/plan', async (req) => routines.proposeRoutine(req.user.id, RoutinePlanInputSchema.parse(req.body)));

  /** Confirma la rutina de hoy con un toque. Idempotente por día: repetir devuelve la misma sesión y no escribe más mensajes. */
  app.post('/api/exercise/routine/confirm', async (req) => {
    const u = req.user;
    const { workout, created } = await routines.confirmRoutineToday(u.id);
    if (created) {
      const names = workout.entries.map((e) => e.exercise.name).join(', ');
      await chat.saveMessage(u.id, { role: 'USER', text: `Rutina de hoy hecha: ${names}` });
      await chat.saveMessage(u.id, { role: 'ASSISTANT', text: `Apuntado: ${names} (${Math.round(workout.kcal)} kcal).`, artifacts: [{ type: 'workout', workoutId: workout.id }] });
      req.log.info({ workoutId: workout.id, entries: workout.entries.length }, 'rutina de hoy confirmada sin modelo');
    }
    return workout;
  });

  /** Sesión apuntada a mano desde la web. Idempotente por `clientRequestId`; `date` opcional (última semana, nunca futuro). */
  app.post('/api/exercise/workouts', async (req) => {
    const workout = await workouts.logManualWorkout(req.user.id, ManualWorkoutInputSchema.parse(req.body));
    req.log.info({ workoutId: workout.id, entries: workout.entries.length, date: workout.localDate }, 'sesión de ejercicio apuntada a mano');
    return workout;
  });
  app.post('/api/exercise/workouts/:id/entries', async (req) => workouts.addWorkoutEntry(req.user.id, idOf(req), CatalogEntryInputSchema.parse(req.body)));
  /** Deshace el borrado de una sesión. */
  app.post('/api/exercise/workouts/:id/restore', async (req) => workouts.restoreWorkout(req.user.id, idOf(req)));
  app.get('/api/exercise/workouts/:id', async (req) => workouts.getWorkout(req.user.id, idOf(req)));
  app.delete('/api/exercise/workouts/:id', async (req) => {
    await workouts.deleteWorkout(req.user.id, idOf(req));
    return { deleted: true };
  });
  /** Quita un ejercicio de su sesión; si era el último, se borra la sesión (`workout: null`). */
  app.delete('/api/exercise/entries/:id', async (req) => ({ deleted: true, ...(await workouts.deleteWorkoutEntry(req.user.id, idOf(req))) }));
  app.patch('/api/exercise/entries/:id', async (req) => workouts.updateWorkoutEntry(req.user.id, idOf(req), UpdateWorkoutEntryInputSchema.parse(req.body)));
}
