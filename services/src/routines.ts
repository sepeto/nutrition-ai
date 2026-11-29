// Rutina: la plantilla semanal de ejercicio de un usuario (una por usuario; guardarla la reemplaza entera), lo que
// toca hoy con lo ya hecho, y confirmar la de hoy con un toque (registra la sesión sin pasar por ningún modelo).
// Una rutina no cuenta nada por sí sola: solo cuenta la sesión confirmada o contada. Puede tener vigencia (`endsOn`):
// pasado ese día sigue guardada pero ya no propone nada. `proposeRoutine` es el asistente (sin modelo, no guarda).
import { prisma, type Prisma } from '@nutrition/database';
import { RoutineInputSchema, type RoutineDTO, type RoutineInput, type RoutineItemDTO, type RoutinePlanDTO, type RoutinePlanInput, type RoutineTodayDTO, type WorkoutDTO } from '@nutrition/shared';
import { emitChange } from './events';
import { assertEntryDuration, entryKcal, weekdayOf } from './exercise';
import { planRoutine } from './routinePlanner';
import { addDays, today } from './time';
import { bodyWeight, getWorkout, listExercises, listWorkouts, logWorkoutResult, recentExercises, resolveExercise, toExerciseDTO } from './workouts';

const routineInclude = {
  items: { include: { exercise: true }, orderBy: [{ weekday: 'asc' }, { position: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.RoutineInclude;
type RoutineRow = Prisma.RoutineGetPayload<{ include: typeof routineInclude }>;

/**
 * Último día de una rutina que dura `weeks` semanas contando la de `date`: el domingo de la última (1 = el de esta
 * misma semana). Creada en domingo, la semana en curso ya no cuenta (se acabaría hoy): empieza a contar mañana.
 */
export function routineEndDate(date: string, weeks: number): string {
  const weekday = weekdayOf(date);
  return addDays(date, 7 * weeks - (weekday === 7 ? 0 : weekday));
}

const toRoutineDTO = (r: RoutineRow, date: string): RoutineDTO => ({
  id: r.id, name: r.name, updatedAt: r.updatedAt.toISOString(), endsOn: r.endsOn, expired: r.endsOn !== null && r.endsOn < date,
  items: r.items.map((i): RoutineItemDTO => ({ id: i.id, weekday: i.weekday, exercise: toExerciseDTO(i.exercise), minutes: i.minutes, sets: i.sets, reps: i.reps, weightKg: i.weightKg })),
});

const todayOf = async (userId: string) => today((await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } })).timezone);

export async function getRoutine(userId: string): Promise<RoutineDTO | null> {
  const [r, date] = await Promise.all([prisma.routine.findUnique({ where: { userId }, include: routineInclude }), todayOf(userId)]);
  return r ? toRoutineDTO(r, date) : null;
}

/**
 * El asistente: una semana propuesta para las respuestas de la entrevista, con lo que la persona ya hace por delante
 * y las kcal con su peso. No guarda nada: la rutina se crea al confirmar, con `setRoutine`.
 */
export async function proposeRoutine(userId: string, raw: RoutinePlanInput): Promise<RoutinePlanDTO> {
  const [catalog, recents, weight] = await Promise.all([listExercises(), recentExercises(userId, 1000), bodyWeight(prisma, userId)]);
  return planRoutine(raw, catalog, { usual: new Set(recents.map((r) => r.exercise.id)), bodyKg: weight.kg });
}

/**
 * Guarda la rutina ENTERA: nombre y todos sus ejercicios sustituyen a lo que hubiera. `weeks` fija la vigencia
 * (semanas contando la actual; null = sin fin); si no viene, se conserva la que tuviera.
 */
export async function setRoutine(userId: string, raw: RoutineInput): Promise<RoutineDTO> {
  const input = RoutineInputSchema.parse(raw);
  const endsOn = input.weeks === undefined ? undefined : input.weeks === null ? null : routineEndDate(await todayOf(userId), input.weeks);
  await prisma.$transaction(async (tx) => {
    const items = [];
    for (const [position, i] of input.items.entries()) {
      const exercise = await resolveExercise(tx, i);
      assertEntryDuration(exercise, i); // el mismo tope que al registrar: una rutina imposible no se guarda
      items.push({ weekday: i.weekday, exerciseId: exercise.id, minutes: i.minutes ?? null, sets: i.sets ?? null, reps: i.reps ?? null, weightKg: i.weightKg ?? null, position });
    }
    const routine = await tx.routine.upsert({ where: { userId }, update: { name: input.name.trim(), endsOn }, create: { userId, name: input.name.trim(), endsOn } });
    await tx.routineItem.deleteMany({ where: { routineId: routine.id } });
    await tx.routineItem.createMany({ data: items.map((i) => ({ ...i, routineId: routine.id })) });
  });
  emitChange('exercise');
  return (await getRoutine(userId))!;
}

/** Borra la rutina de verdad: se vuelve al estado «sin rutina». Las sesiones ya hechas no se tocan. */
export async function deleteRoutine(userId: string): Promise<{ deleted: boolean }> {
  const { count } = await prisma.routine.deleteMany({ where: { userId } });
  if (count) emitChange('exercise');
  return { deleted: count > 0 };
}

/** Id de idempotencia de la rutina confirmada de un día (con el usuario: no puede chocar con el de otro). */
const routineRequestId = (userId: string, date: string) => `routine:${userId}:${date}`;

/** Lo que toca hoy según la rutina. Un ejercicio está hecho si ya aparece en alguna sesión del día (venga de donde venga). */
export async function routineToday(userId: string): Promise<RoutineTodayDTO> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const date = today(user.timezone);
  const weekday = weekdayOf(date);
  const [routine, workouts, weight, confirmed] = await Promise.all([
    getRoutine(userId), listWorkouts(userId, date), bodyWeight(prisma, userId),
    prisma.workout.findUnique({ where: { clientRequestId: routineRequestId(userId, date) }, select: { id: true } }),
  ]);
  const done = new Set(workouts.flatMap((w) => w.entries.map((e) => e.exercise.id)));
  const expired = routine?.expired ?? false;
  return {
    date, weekday, routineName: routine?.name ?? null, workoutId: confirmed?.id ?? null, endsOn: routine?.endsOn ?? null, expired,
    items: (expired ? [] : routine?.items ?? []).filter((i) => i.weekday === weekday).map((i) => ({ ...i, done: done.has(i.exercise.id), estimatedKcal: entryKcal(i.exercise, i, weight.kg) })),
  };
}

/**
 * Confirma la rutina de hoy: registra como sesión `ROUTINE` lo que toca y aún no está hecho. Idempotente por día:
 * repetir devuelve la misma sesión (`created: false`). Sin nada que confirmar, RangeError.
 */
export async function confirmRoutineToday(userId: string): Promise<{ workout: WorkoutDTO; created: boolean }> {
  const plan = await routineToday(userId);
  if (plan.workoutId) return { workout: await getWorkout(userId, plan.workoutId), created: false };
  if (plan.expired) throw new RangeError('La rutina ya terminó: renuévala o crea otra');
  if (!plan.items.length) throw new RangeError('La rutina no tiene nada para hoy');
  const pending = plan.items.filter((i) => !i.done);
  if (!pending.length) {
    // Puede ser que otra confirmación simultánea acabe de registrarlo: entonces es esa sesión, no un error.
    const twin = await prisma.workout.findUnique({ where: { clientRequestId: routineRequestId(userId, plan.date) }, select: { id: true } });
    if (twin) return { workout: await getWorkout(userId, twin.id), created: false };
    throw new RangeError('Lo de hoy ya está registrado');
  }
  // `created` es el de la escritura real: con varias confirmaciones a la vez solo una crea (y solo ella escribe en el chat).
  return logWorkoutResult(userId, {
    source: 'ROUTINE', note: plan.routineName ?? undefined, clientRequestId: routineRequestId(userId, plan.date),
    entries: pending.map((i) => ({ exerciseId: i.exercise.id, minutes: i.minutes, sets: i.sets, reps: i.reps, weightKg: i.weightKg })),
  });
}
