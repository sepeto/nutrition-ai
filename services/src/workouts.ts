// Ejercicio contra la base de datos: catálogo de ejercicios (búsqueda y altas estimadas), sesiones hechas (registrar,
// leer, corregir, borrar) y los resúmenes del día y de la semana. Las cuentas son de `exercise.ts`.
import { prisma, type ExerciseCatalog, type Prisma, type Tx } from '@nutrition/database';
import {
  CatalogEntryInputSchema, ExerciseEstimateSchema, ExercisePreviewInputSchema, LogWorkoutInputSchema, ManualWorkoutInputSchema, UpdateWorkoutEntryInputSchema,
  animationFor, isValidAmount,
  type CatalogEntryInput, type DayExerciseDTO, type ExerciseDTO, type ExerciseEstimate, type ExercisePreviewDTO, type ExercisePreviewInput, type LogWorkoutInput,
  type ManualWorkoutInput, type RecentExerciseDTO, type UpdateWorkoutEntryInput, type WeeklyExerciseDTO, type WorkoutDTO,
} from '@nutrition/shared';
import { normalizeFoodName, searchWords } from './catalog';
import { emitChange } from './events';
import { DEFAULT_BODY_WEIGHT_KG, DEFAULT_SECONDS_PER_REP, clampMet, cleanMuscles, entryKcal, levelsOf, muscleLoads, musclesWorked, weeklySummary } from './exercise';
import { NotFoundError } from './meals';
import { addDays, nutritionDay, today } from './time';

const r1 = (n: number) => Math.round(n * 10) / 10;

// ───────────── Catálogo ─────────────

export const toExerciseDTO = (e: ExerciseCatalog): ExerciseDTO => ({
  id: e.id, name: e.name, kind: e.kind, met: e.met, secondsPerRep: e.secondsPerRep,
  primaryMuscles: cleanMuscles(e.primaryMuscles), secondaryMuscles: cleanMuscles(e.secondaryMuscles),
  equipment: e.equipment, videoUrl: e.videoUrl, animation: animationFor(e.name), source: e.source,
});

/** Búsqueda por palabras, como la de alimentos: más coincidencias primero y, a igualdad, el nombre más corto. */
export async function searchExercises(query: string, limit = 6): Promise<ExerciseDTO[]> {
  const words = searchWords(query);
  if (!words.length) return [];
  const rows = await prisma.exerciseCatalog.findMany({ where: { OR: words.map((w) => ({ normalizedName: { contains: w } })) }, take: 200 });
  const score = (e: ExerciseCatalog) => words.filter((w) => e.normalizedName.includes(w)).length;
  return rows
    .sort((a, b) => score(b) - score(a) || Number(b.source === 'CATALOG') - Number(a.source === 'CATALOG') || a.normalizedName.length - b.normalizedName.length)
    .slice(0, limit)
    .map(toExerciseDTO);
}

/** Todo el catálogo, por nombre (para el mapa de músculos de la web). */
export async function listExercises(): Promise<ExerciseDTO[]> {
  const rows = await prisma.exerciseCatalog.findMany({ orderBy: { name: 'asc' } });
  return rows.map(toExerciseDTO);
}

/**
 * Alta de un ejercicio estimado por Claude (nombre, tipo, MET y músculos). Si ya existe ese nombre, NO se pisa: se
 * reutiliza. El MET se acota a 1,5-16 y los músculos a la lista cerrada.
 */
export async function getOrCreateEstimatedExercise(tx: Tx, name: string, raw: ExerciseEstimate): Promise<ExerciseCatalog> {
  const normalizedName = normalizeFoodName(name);
  if (!normalizedName) throw new RangeError('El ejercicio necesita un nombre');
  const existing = await tx.exerciseCatalog.findUnique({ where: { normalizedName } });
  if (existing) return existing;
  const e = ExerciseEstimateSchema.parse(raw);
  const primary = cleanMuscles(e.primaryMuscles);
  return tx.exerciseCatalog.create({
    data: {
      name: name.trim(), normalizedName, source: 'ESTIMATED', kind: e.kind, met: clampMet(e.met),
      secondsPerRep: e.secondsPerRep ?? DEFAULT_SECONDS_PER_REP, equipment: e.equipment ?? 'NONE',
      primaryMuscles: primary, secondaryMuscles: cleanMuscles(e.secondaryMuscles).filter((m) => !primary.includes(m)),
    },
  });
}

/** Resuelve la referencia a un ejercicio (id del catálogo, o nombre + estimación) dentro de la transacción. */
export async function resolveExercise(tx: Tx, ref: { exerciseId?: string; name?: string; estimate?: ExerciseEstimate }): Promise<ExerciseCatalog> {
  if (!ref.exerciseId) return getOrCreateEstimatedExercise(tx, ref.name!, ref.estimate!);
  const found = await tx.exerciseCatalog.findUnique({ where: { id: ref.exerciseId } });
  if (!found) throw new NotFoundError(`No existe el ejercicio ${ref.exerciseId}`);
  return found;
}

// ───────────── Sesiones ─────────────

const workoutInclude = {
  entries: { include: { exercise: true }, orderBy: [{ position: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.WorkoutInclude;
type WorkoutRow = Prisma.WorkoutGetPayload<{ include: typeof workoutInclude }>;

export function toWorkoutDTO(w: WorkoutRow): WorkoutDTO {
  const entries = w.entries.map((e) => ({ id: e.id, exercise: toExerciseDTO(e.exercise), minutes: e.minutes, sets: e.sets, reps: e.reps, weightKg: e.weightKg, kcal: e.kcal }));
  return {
    id: w.id, source: w.source, performedAt: w.performedAt.toISOString(), localDate: w.localDate, note: w.note,
    kcal: r1(entries.reduce((s, e) => s + e.kcal, 0)), bodyWeightKg: w.bodyWeightKg, weightAssumed: w.weightAssumed, entries,
  };
}

/** Peso corporal para las cuentas: el último anotado; si no hay ninguno, 70 kg y se avisa (`assumed`). */
export async function bodyWeight(db: Tx | typeof prisma, userId: string): Promise<{ kg: number; assumed: boolean }> {
  const w = await db.weightLog.findFirst({ where: { userId }, orderBy: { localDate: 'desc' } });
  return w ? { kg: w.weightKg, assumed: false } : { kg: DEFAULT_BODY_WEIGHT_KG, assumed: true };
}

/** El peso con el que se calcularía ahora una sesión nueva (para avisar en la web si es el supuesto). */
export const currentBodyWeight = (userId: string) => bodyWeight(prisma, userId);

/**
 * Registra una sesión de ejercicio HECHA. Idempotente por clientRequestId: repetir la llamada devuelve la ya creada.
 * Las kcal de cada entrada se calculan aquí, con el peso del usuario en ese momento, y se guardan.
 */
export async function logWorkout(userId: string, raw: LogWorkoutInput, opts: { localDate?: string } = {}): Promise<WorkoutDTO> {
  const input = LogWorkoutInputSchema.parse(raw);
  const id = await prisma.$transaction(async (tx) => {
    if (input.clientRequestId) {
      const dup = await tx.workout.findUnique({ where: { clientRequestId: input.clientRequestId } });
      if (dup) return dup.id;
    }
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    // Con `localDate` (sesión apuntada a mano en un día pasado) la hora no se conoce: mediodía de ese día.
    const performedAt = opts.localDate ? new Date(`${opts.localDate}T12:00:00Z`) : input.performedAt ? new Date(input.performedAt) : new Date();
    const weight = await bodyWeight(tx, userId);
    const entries = [];
    for (const [position, e] of input.entries.entries()) {
      const exercise = await resolveExercise(tx, e);
      const amount = { minutes: e.minutes ?? null, sets: e.sets ?? null, reps: e.reps ?? null };
      entries.push({ exerciseId: exercise.id, ...amount, weightKg: e.weightKg ?? null, kcal: entryKcal(exercise, amount, weight.kg), position });
    }
    const workout = await tx.workout.create({
      data: {
        userId, localDate: opts.localDate ?? nutritionDay(performedAt, user.timezone).date, performedAt, source: input.source, note: input.note?.trim() || null,
        bodyWeightKg: weight.kg, weightAssumed: weight.assumed, clientRequestId: input.clientRequestId, entries: { create: entries },
      },
    });
    return workout.id;
  });
  emitChange('exercise');
  return getWorkout(userId, id);
}

export async function getWorkout(userId: string, workoutId: string): Promise<WorkoutDTO> {
  const w = await prisma.workout.findFirst({ where: { id: workoutId, userId, deletedAt: null }, include: workoutInclude });
  if (!w) throw new NotFoundError('Sesión de ejercicio no encontrada');
  return toWorkoutDTO(w);
}

export async function listWorkouts(userId: string, from: string, to = from): Promise<WorkoutDTO[]> {
  const rows = await prisma.workout.findMany({
    where: { userId, deletedAt: null, localDate: { gte: from, lte: to } }, include: workoutInclude, orderBy: [{ performedAt: 'asc' }, { id: 'asc' }],
  });
  return rows.map(toWorkoutDTO);
}

/** Borrado lógico. Libera el clientRequestId: así, tras borrar la rutina confirmada de hoy, se puede volver a confirmar. */
export async function deleteWorkout(userId: string, workoutId: string): Promise<void> {
  const { count } = await prisma.workout.updateMany({ where: { id: workoutId, userId, deletedAt: null }, data: { deletedAt: new Date(), clientRequestId: null } });
  if (!count) throw new NotFoundError('Sesión de ejercicio no encontrada');
  emitChange('exercise');
}

/**
 * Corrige una entrada (minutos, series, repeticiones, carga) y recalcula sus kcal con el peso con el que se registró
 * la sesión. Dar minutos borra series y repeticiones, y al revés: una entrada es una cosa o la otra.
 */
export async function updateWorkoutEntry(userId: string, entryId: string, raw: UpdateWorkoutEntryInput): Promise<WorkoutDTO> {
  const patch = UpdateWorkoutEntryInputSchema.parse(raw);
  const entry = await prisma.workoutEntry.findFirst({ where: { id: entryId, workout: { userId, deletedAt: null } }, include: { exercise: true, workout: true } });
  if (!entry) throw new NotFoundError('Entrada de ejercicio no encontrada');
  const byTime = patch.minutes != null;
  const bySets = patch.sets != null || patch.reps != null;
  if (byTime && bySets) throw new RangeError('Indica minutos, o bien series y repeticiones (no las dos cosas)');
  const amount = byTime
    ? { minutes: patch.minutes!, sets: null, reps: null }
    : bySets
      ? { minutes: null, sets: patch.sets ?? entry.sets, reps: patch.reps ?? entry.reps }
      : { minutes: entry.minutes, sets: entry.sets, reps: entry.reps };
  if (!isValidAmount(amount)) throw new RangeError('Faltan las series o las repeticiones');
  await prisma.workoutEntry.update({
    where: { id: entryId },
    data: { ...amount, weightKg: patch.weightKg === undefined ? entry.weightKg : patch.weightKg, kcal: entryKcal(entry.exercise, amount, entry.workout.bodyWeightKg) },
  });
  emitChange('exercise');
  return getWorkout(userId, entry.workoutId);
}

/**
 * Lo que saldría de unas entradas SIN guardar nada: kcal de cada una y del total (con el peso actual), músculos y su
 * carga. Es lo que pinta la web mientras se ajusta una cantidad; usa las mismas funciones que `logWorkout`.
 */
export async function previewWorkout(userId: string, raw: ExercisePreviewInput): Promise<ExercisePreviewDTO> {
  const input = ExercisePreviewInputSchema.parse(raw);
  const ids = [...new Set(input.entries.map((e) => e.exerciseId))];
  const [rows, weight] = await Promise.all([prisma.exerciseCatalog.findMany({ where: { id: { in: ids } } }), bodyWeight(prisma, userId)]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const entries = input.entries.map((e) => {
    const exercise = byId.get(e.exerciseId);
    if (!exercise) throw new NotFoundError(`No existe el ejercicio ${e.exerciseId}`);
    const amount = { minutes: e.minutes ?? null, sets: e.sets ?? null, reps: e.reps ?? null };
    return { exercise: toExerciseDTO(exercise), ...amount, weightKg: e.weightKg ?? null, kcal: entryKcal(exercise, amount, weight.kg) };
  });
  const muscles = muscleLoads(entries.map((e) => ({ ...e.exercise, minutes: e.minutes, sets: e.sets })), 'day');
  return {
    entries, kcal: r1(entries.reduce((s, e) => s + e.kcal, 0)), bodyWeightKg: weight.kg, weightAssumed: weight.assumed,
    ...musclesWorked(entries.map((e) => e.exercise)), muscles, levels: levelsOf(muscles),
  };
}

/** Días hacia atrás en los que se puede apuntar a mano una sesión (hoy incluido: la última semana). */
export const MANUAL_BACKDATE_DAYS = 6;

/**
 * Sesión apuntada a mano desde la web (`MANUAL`): ejercicios del catálogo, idempotente por clientRequestId y, si se
 * indica, en un día pasado de la última semana. Nunca en el futuro.
 */
export async function logManualWorkout(userId: string, raw: ManualWorkoutInput): Promise<WorkoutDTO> {
  const input = ManualWorkoutInputSchema.parse(raw);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const now = today(user.timezone);
  if (input.date && input.date > now) throw new RangeError('No se puede apuntar ejercicio en un día futuro');
  if (input.date && input.date < addDays(now, -MANUAL_BACKDATE_DAYS)) throw new RangeError('Solo se puede apuntar ejercicio de la última semana');
  // El id de idempotencia lleva el usuario: el de un cliente no puede chocar con el de otro.
  const clientRequestId = input.clientRequestId ? `manual:${userId}:${input.clientRequestId}` : undefined;
  return logWorkout(userId, { source: 'MANUAL', note: input.note, entries: input.entries, clientRequestId }, input.date && input.date !== now ? { localDate: input.date } : {});
}

/** Añade un ejercicio del catálogo al final de una sesión existente. Las kcal, con el peso de la sesión. */
export async function addWorkoutEntry(userId: string, workoutId: string, raw: CatalogEntryInput): Promise<WorkoutDTO> {
  const e = CatalogEntryInputSchema.parse(raw);
  await prisma.$transaction(async (tx) => {
    const workout = await tx.workout.findFirst({ where: { id: workoutId, userId, deletedAt: null }, include: { entries: { select: { position: true } } } });
    if (!workout) throw new NotFoundError('Sesión de ejercicio no encontrada');
    const exercise = await resolveExercise(tx, { exerciseId: e.exerciseId });
    const amount = { minutes: e.minutes ?? null, sets: e.sets ?? null, reps: e.reps ?? null };
    await tx.workoutEntry.create({
      data: { workoutId, exerciseId: exercise.id, ...amount, weightKg: e.weightKg ?? null, kcal: entryKcal(exercise, amount, workout.bodyWeightKg), position: Math.max(-1, ...workout.entries.map((x) => x.position)) + 1 },
    });
  });
  emitChange('exercise');
  return getWorkout(userId, workoutId);
}

/**
 * Quita un ejercicio de una sesión. Si era el último, la sesión se borra (marcada, con su entrada dentro, para poder
 * recuperarla con `restoreWorkout`) y se devuelve `workout: null`.
 */
export async function deleteWorkoutEntry(userId: string, entryId: string): Promise<{ workout: WorkoutDTO | null }> {
  const entry = await prisma.workoutEntry.findFirst({ where: { id: entryId, workout: { userId, deletedAt: null } }, include: { workout: { include: { _count: { select: { entries: true } } } } } });
  if (!entry) throw new NotFoundError('Entrada de ejercicio no encontrada');
  if (entry.workout._count.entries <= 1) {
    await deleteWorkout(userId, entry.workoutId);
    return { workout: null };
  }
  await prisma.workoutEntry.delete({ where: { id: entryId } });
  emitChange('exercise');
  return { workout: await getWorkout(userId, entry.workoutId) };
}

/** Deshace un borrado de sesión (el «Deshacer» de la web). Solo las del propio usuario. */
export async function restoreWorkout(userId: string, workoutId: string): Promise<WorkoutDTO> {
  const { count } = await prisma.workout.updateMany({ where: { id: workoutId, userId, deletedAt: { not: null } }, data: { deletedAt: null } });
  if (!count) throw new NotFoundError('No hay ninguna sesión borrada con ese id');
  emitChange('exercise');
  return getWorkout(userId, workoutId);
}

/** Ventana de «recientes y frecuentes». */
const RECENT_DAYS = 90;

/**
 * Ejercicios que la persona ya ha hecho en los últimos 90 días, sin tabla propia: salen de sus sesiones. Primero los
 * más repetidos y, a igualdad, los más recientes. `last` es la última cantidad (para proponerla al volver a apuntarlo).
 */
export async function recentExercises(userId: string, limit = 12): Promise<RecentExerciseDTO[]> {
  const rows = await prisma.workoutEntry.findMany({
    where: { workout: { userId, deletedAt: null, performedAt: { gte: new Date(Date.now() - RECENT_DAYS * 86400_000) } } },
    include: { exercise: true, workout: { select: { localDate: true, performedAt: true } } },
    orderBy: [{ workout: { performedAt: 'desc' } }, { position: 'asc' }],
  });
  const byExercise = new Map<string, RecentExerciseDTO>();
  for (const r of rows) {
    const seen = byExercise.get(r.exerciseId);
    if (seen) seen.times += 1;
    else byExercise.set(r.exerciseId, { exercise: toExerciseDTO(r.exercise), times: 1, lastDate: r.workout.localDate, last: { minutes: r.minutes, sets: r.sets, reps: r.reps, weightKg: r.weightKg } });
  }
  return [...byExercise.values()].sort((a, b) => b.times - a.times || b.lastDate.localeCompare(a.lastDate)).slice(0, limit);
}

/** Ids de sesiones y entradas de los últimos 7 días, para reparar los que el modelo copia mal (ver `meals.closestId`). */
export async function recentIds(userId: string): Promise<{ workoutIds: string[]; entryIds: string[] }> {
  const rows = await prisma.workout.findMany({
    where: { userId, deletedAt: null, performedAt: { gte: new Date(Date.now() - 7 * 86400_000) } }, select: { id: true, entries: { select: { id: true } } },
  });
  return { workoutIds: rows.map((w) => w.id), entryIds: rows.flatMap((w) => w.entries.map((e) => e.id)) };
}

// ───────────── Resúmenes ─────────────

/** El ejercicio de un día: kcal netas, músculos trabajados y sesiones. */
export async function dayExercise(userId: string, date: string): Promise<DayExerciseDTO> {
  const workouts = await listWorkouts(userId, date);
  const entries = workouts.flatMap((w) => w.entries);
  const muscles = muscleLoads(entries.map((e) => ({ ...e.exercise, minutes: e.minutes, sets: e.sets })), 'day');
  return {
    date, kcal: r1(workouts.reduce((s, w) => s + w.kcal, 0)), weightAssumed: workouts.some((w) => w.weightAssumed),
    ...musclesWorked(entries.map((e) => e.exercise)), muscles, levels: levelsOf(muscles), workouts,
  };
}

/** Reparto por grupo muscular de los 7 días que acaban en `endDate` (incluido). */
export async function weekExercise(userId: string, endDate: string): Promise<WeeklyExerciseDTO> {
  const from = addDays(endDate, -6);
  const workouts = await listWorkouts(userId, from, endDate);
  const entries = workouts.flatMap((w) => w.entries.map((e) => ({
    kind: e.exercise.kind, primaryMuscles: e.exercise.primaryMuscles, secondaryMuscles: e.exercise.secondaryMuscles, minutes: e.minutes, sets: e.sets, kcal: e.kcal,
  })));
  return weeklySummary(entries, workouts.length, from, endDate);
}
