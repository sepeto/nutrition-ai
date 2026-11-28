// Sección «Ejercicio»: día, reparto semanal, catálogo, rutina y sesiones. Sin LLM: todo son llamadas directas a
// servicios. (`GET /api/day`, en dashboard.ts, trae además `exercise`, `goalAdjusted` y `energy`.) Confirmar la rutina de hoy deja en el chat el par de mensajes, como «lo de siempre» con las comidas.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { chat, routines, time, workouts } from '@nutrition/services';
import { DateSchema, RoutineInputSchema, UpdateWorkoutEntryInputSchema, type ExerciseDayDTO } from '@nutrition/shared';

export async function exerciseRoutes(app: FastifyInstance) {
  const idOf = (req: { params: unknown }) => (req.params as { id: string }).id;

  /** El ejercicio de un día (kcal, músculos, sesiones) y lo que toca HOY según la rutina, con lo ya hecho. */
  app.get('/api/exercise/day', async (req): Promise<ExerciseDayDTO> => {
    const u = req.user;
    const { date } = z.object({ date: DateSchema.optional() }).parse(req.query);
    const [day, routine] = await Promise.all([workouts.dayExercise(u.id, date ?? time.today(u.timezone)), routines.routineToday(u.id)]);
    return { ...day, routine };
  });

  /** Reparto por grupo muscular de los 7 días que acaban en `end` (hoy si falta). */
  app.get('/api/exercise/week', async (req) => {
    const u = req.user;
    const { end } = z.object({ end: DateSchema.optional() }).parse(req.query);
    return workouts.weekExercise(u.id, end ?? time.today(u.timezone));
  });

  /** Catálogo completo de ejercicios, con sus músculos (para el mapa). */
  app.get('/api/exercise/catalog', async () => workouts.listExercises());

  app.get('/api/exercise/routine', async (req) => routines.getRoutine(req.user.id));
  app.put('/api/exercise/routine', async (req) => routines.setRoutine(req.user.id, RoutineInputSchema.parse(req.body)));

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

  app.get('/api/exercise/workouts/:id', async (req) => workouts.getWorkout(req.user.id, idOf(req)));
  app.delete('/api/exercise/workouts/:id', async (req) => {
    await workouts.deleteWorkout(req.user.id, idOf(req));
    return { deleted: true };
  });
  app.patch('/api/exercise/entries/:id', async (req) => workouts.updateWorkoutEntry(req.user.id, idOf(req), UpdateWorkoutEntryInputSchema.parse(req.body)));
}
