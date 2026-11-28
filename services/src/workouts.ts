// Ejercicio contra la base de datos: catálogo de ejercicios (búsqueda y altas estimadas), sesiones hechas (registrar,
// leer, corregir, borrar) y los resúmenes del día y de la semana. Las cuentas son de `exercise.ts`.
import { prisma, type ExerciseCatalog, type Prisma, type Tx } from '@nutrition/database';
import {
  CatalogEntryInputSchema, ExerciseEstimateSchema, ExercisePreviewInputSchema, LogWorkoutInputSchema, ManualWorkoutInputSchema, UpdateWorkoutEntryInputSchema,
  MUSCLE_LABEL, animationFor, isValidAmount, partsOf,
  type CatalogEntryInput, type DayExerciseDTO, type ExerciseDTO, type ExerciseEstimate, type ExercisePreviewDTO, type ExercisePreviewInput, type LogWorkoutInput,
  type LoadPeriod, type ManualWorkoutInput, type MuscleFocusDTO, type MuscleId, type RecentExerciseDTO, type UpdateWorkoutEntryInput, type WeeklyExerciseDTO, type WorkoutDTO,
} from '@nutrition/shared';
import { normalizeFoodName, searchWords } from './catalog';
import { emitChange } from './events';
import { DEFAULT_BODY_WEIGHT_KG, DEFAULT_SECONDS_PER_REP, assertEntryDuration, assertSessionDuration, clampMet, cleanMuscles, cleanParts, daysBetween, partLoads, entryKcal, entrySeconds, levelsOf, muscleLoads, musclesWorked, periodRange, rankForMuscle, strengthFirst, coverParts, orderedMuscles, exerciseFocus, focusLevels, orderForPart, weeklySummary, type EntryForSummary } from './exercise';
import { ConflictError, NotFoundError, isUniqueViolation } from './meals';
import { addDays, nutritionDay, today } from './time';

const r1 = (n: number) => Math.round(n * 10) / 10;

// ───────────── Catálogo ─────────────

export const toExerciseDTO = (e: ExerciseCatalog): ExerciseDTO => ({
  id: e.id, name: e.name, kind: e.kind, met: e.met, secondsPerRep: e.secondsPerRep,
  primaryMuscles: cleanMuscles(e.primaryMuscles), secondaryMuscles: cleanMuscles(e.secondaryMuscles),
  parts: cleanParts(e.parts), stretch: e.stretch, warmup: e.warmup, howTo: e.howTo, focus: exerciseFocus(e.primaryMuscles, e.secondaryMuscles, e.parts),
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
  const primary = orderedMuscles(e.primaryMuscles);
  return tx.exerciseCatalog.create({
    data: {
      name: name.trim(), normalizedName, source: 'ESTIMATED', kind: e.kind, met: clampMet(e.met),
      secondsPerRep: e.stretch ? 1 : e.secondsPerRep ?? DEFAULT_SECONDS_PER_REP, equipment: e.equipment ?? 'NONE', stretch: e.stretch ?? false,
      primaryMuscles: primary, secondaryMuscles: orderedMuscles(e.secondaryMuscles).filter((m) => !primary.includes(m)),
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
  return (await logWorkoutResult(userId, raw, opts)).workout;
}

/**
 * Como `logWorkout`, pero dice además si ESTA llamada creó la sesión (`created`). Con varias llamadas gemelas a la vez
 * solo una crea: las demás chocan con la clave única de `clientRequestId` (P2002) y devuelven la ya creada.
 */
export async function logWorkoutResult(userId: string, raw: LogWorkoutInput, opts: { localDate?: string } = {}): Promise<{ workout: WorkoutDTO; created: boolean }> {
  const input = LogWorkoutInputSchema.parse(raw);
  let result: { id: string; created: boolean };
  try {
    result = await createWorkout(userId, input, opts);
  } catch (e) {
    if (!input.clientRequestId || !isUniqueViolation(e)) throw e;
    const dup = await prisma.workout.findUnique({ where: { clientRequestId: input.clientRequestId }, select: { id: true } });
    if (!dup) throw e; // el choque era de otra cosa
    result = { id: dup.id, created: false };
  }
  if (result.created) emitChange('exercise');
  return { workout: await getWorkout(userId, result.id), created: result.created };
}

async function createWorkout(userId: string, input: ReturnType<typeof LogWorkoutInputSchema.parse>, opts: { localDate?: string }): Promise<{ id: string; created: boolean }> {
  return prisma.$transaction(async (tx) => {
    if (input.clientRequestId) {
      const dup = await tx.workout.findUnique({ where: { clientRequestId: input.clientRequestId } });
      if (dup) return { id: dup.id, created: false };
    }
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    // Con `localDate` (sesión apuntada a mano en un día pasado) la hora no se conoce: mediodía de ese día.
    const performedAt = opts.localDate ? new Date(`${opts.localDate}T12:00:00Z`) : input.performedAt ? new Date(input.performedAt) : new Date();
    const weight = await bodyWeight(tx, userId);
    const entries = [];
    let seconds = 0;
    for (const [position, e] of input.entries.entries()) {
      const exercise = await resolveExercise(tx, e);
      const amount = { minutes: e.minutes ?? null, sets: e.sets ?? null, reps: e.reps ?? null };
      seconds += assertEntryDuration(exercise, amount);
      entries.push({ exerciseId: exercise.id, ...amount, weightKg: e.weightKg ?? null, kcal: entryKcal(exercise, amount, weight.kg), position });
    }
    assertSessionDuration(seconds);
    const workout = await tx.workout.create({
      data: {
        userId, localDate: opts.localDate ?? nutritionDay(performedAt, user.timezone).date, performedAt, source: input.source, note: input.note?.trim() || null,
        bodyWeightKg: weight.kg, weightAssumed: weight.assumed, clientRequestId: input.clientRequestId, entries: { create: entries },
      },
    });
    return { id: workout.id, created: true };
  });
}

/** Una sesión «viva»: sin borrar y con algún ejercicio. Las lecturas nunca devuelven una sesión vacía. */
const ALIVE = { deletedAt: null, entries: { some: {} } } satisfies Prisma.WorkoutWhereInput;

/** Bloquea la fila de la sesión hasta el final de la transacción: sus escrituras (añadir, corregir, quitar) van de una en una. */
const lockWorkout = (tx: Tx, workoutId: string) => tx.$queryRaw`SELECT id FROM "Workout" WHERE id = ${workoutId} FOR UPDATE`;

export async function getWorkout(userId: string, workoutId: string): Promise<WorkoutDTO> {
  const w = await prisma.workout.findFirst({ where: { id: workoutId, userId, ...ALIVE }, include: workoutInclude });
  if (!w) throw new NotFoundError('Sesión de ejercicio no encontrada');
  return toWorkoutDTO(w);
}

export async function listWorkouts(userId: string, from: string, to = from): Promise<WorkoutDTO[]> {
  const rows = await prisma.workout.findMany({
    where: { userId, ...ALIVE, localDate: { gte: from, lte: to } }, include: workoutInclude, orderBy: [{ performedAt: 'asc' }, { id: 'asc' }],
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
 * La sesión de una entrada, BLOQUEADA y releída: lo que devuelve es lo que hay ahora, y nadie más la cambia hasta que
 * acabe la transacción. Así dos escrituras simultáneas sobre la misma sesión no se pisan ni la dejan vacía.
 */
async function lockedWorkoutOfEntry(tx: Tx, userId: string, entryId: string) {
  const found = await tx.workoutEntry.findFirst({ where: { id: entryId, workout: { userId, deletedAt: null } }, select: { workoutId: true } });
  if (!found) throw new NotFoundError('Entrada de ejercicio no encontrada');
  const workout = await lockedWorkout(tx, userId, found.workoutId);
  const entry = workout?.entries.find((x) => x.id === entryId);
  if (!workout || !entry) throw new NotFoundError('Entrada de ejercicio no encontrada'); // otra petición la quitó mientras esperábamos
  return { workout, entry };
}

async function lockedWorkout(tx: Tx, userId: string, workoutId: string) {
  await lockWorkout(tx, workoutId);
  return tx.workout.findFirst({ where: { id: workoutId, userId, deletedAt: null }, include: { entries: { include: { exercise: true } } } });
}

const sessionSeconds = (entries: { exercise: { secondsPerRep: number }; minutes: number | null; sets: number | null; reps: number | null }[]) =>
  entries.reduce((s, x) => s + entrySeconds(x.exercise, x), 0);

/**
 * Corrige una entrada (minutos, series, repeticiones, carga) y recalcula sus kcal con el peso con el que se registró
 * la sesión. Dar minutos borra series y repeticiones, y al revés: una entrada es una cosa o la otra. Lee y escribe
 * con la sesión bloqueada: dos correcciones a la vez (`{sets}` y `{reps}`) se aplican las dos.
 */
export async function updateWorkoutEntry(userId: string, entryId: string, raw: UpdateWorkoutEntryInput): Promise<WorkoutDTO> {
  const patch = UpdateWorkoutEntryInputSchema.parse(raw);
  const byTime = patch.minutes != null;
  const bySets = patch.sets != null || patch.reps != null;
  if (byTime && bySets) throw new RangeError('Indica minutos, o bien series y repeticiones (no las dos cosas)');
  const workoutId = await prisma.$transaction(async (tx) => {
    const { workout, entry } = await lockedWorkoutOfEntry(tx, userId, entryId);
    const amount = byTime
      ? { minutes: patch.minutes!, sets: null, reps: null }
      : bySets
        ? { minutes: null, sets: patch.sets ?? entry.sets, reps: patch.reps ?? entry.reps }
        : { minutes: entry.minutes, sets: entry.sets, reps: entry.reps };
    if (!isValidAmount(amount)) throw new RangeError('Faltan las series o las repeticiones');
    if (byTime || bySets) {
      const before = entrySeconds(entry.exercise, entry);
      const after = assertEntryDuration(entry.exercise, amount);
      if (after > before) assertSessionDuration(sessionSeconds(workout.entries) - before + after); // acortar siempre se puede
    }
    await tx.workoutEntry.update({
      where: { id: entryId },
      data: { ...amount, weightKg: patch.weightKg === undefined ? entry.weightKg : patch.weightKg, kcal: entryKcal(entry.exercise, amount, workout.bodyWeightKg) },
    });
    return workout.id;
  });
  emitChange('exercise');
  return getWorkout(userId, workoutId);
}

/**
 * Lo que saldría de unas entradas SIN guardar nada: kcal de cada una y del total, músculos y su carga. Es lo que pinta
 * la web mientras se ajusta una cantidad; usa las mismas funciones (y los mismos topes) que `logWorkout`. El peso es el
 * actual, salvo que se indique `workoutId` (añadir a una sesión que ya existe): entonces es el de ESA sesión, que es
 * con el que `addWorkoutEntry` guardará las kcal. La sesión tiene que ser del usuario (si no, NotFoundError).
 */
export async function previewWorkout(userId: string, raw: ExercisePreviewInput): Promise<ExercisePreviewDTO> {
  const input = ExercisePreviewInputSchema.parse(raw);
  const ids = [...new Set(input.entries.map((e) => e.exerciseId))];
  const session = input.workoutId
    ? await prisma.workout.findFirst({ where: { id: input.workoutId, userId, ...ALIVE }, include: { entries: { include: { exercise: true } } } })
    : null;
  if (input.workoutId && !session) throw new NotFoundError('Sesión de ejercicio no encontrada');
  const [rows, weight] = await Promise.all([
    prisma.exerciseCatalog.findMany({ where: { id: { in: ids } } }),
    session ? { kg: session.bodyWeightKg, assumed: session.weightAssumed } : bodyWeight(prisma, userId),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  let seconds = session ? sessionSeconds(session.entries) : 0;
  const entries = input.entries.map((e) => {
    const exercise = byId.get(e.exerciseId);
    if (!exercise) throw new NotFoundError(`No existe el ejercicio ${e.exerciseId}`);
    const amount = { minutes: e.minutes ?? null, sets: e.sets ?? null, reps: e.reps ?? null };
    seconds += assertEntryDuration(exercise, amount);
    return { exercise: toExerciseDTO(exercise), ...amount, weightKg: e.weightKg ?? null, kcal: entryKcal(exercise, amount, weight.kg) };
  });
  if (entries.length) assertSessionDuration(seconds);
  const muscles = muscleLoads(entries.map((e) => ({ ...e.exercise, minutes: e.minutes, sets: e.sets })), 'day');
  return {
    entries, kcal: r1(entries.reduce((s, e) => s + e.kcal, 0)), bodyWeightKg: weight.kg, weightAssumed: weight.assumed,
    ...musclesWorked(entries.map((e) => e.exercise)), muscles, levels: levelsOf(muscles), focus: focusLevels(entries.map((e) => e.exercise)),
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

/** Margen por si el reloj de quien da la hora va algo adelantado. */
const FUTURE_TOLERANCE_MS = 10 * 60_000;

/**
 * Acota la hora que da un AGENTE para una sesión (`performed_at` de `log_workout`) igual que la sesión manual: nunca
 * en el futuro y, como mucho, `MANUAL_BACKDATE_DAYS` días atrás. El RangeError está escrito para que el modelo rectifique.
 */
export function assertPerformedAt(performedAt: string | undefined, timezone: string, now = new Date()): void {
  if (performedAt === undefined) return;
  const at = new Date(performedAt);
  if (Number.isNaN(at.getTime())) throw new RangeError(`performed_at («${performedAt}») no es una fecha ISO 8601 válida. Ejemplo: 2026-11-28T18:30:00+01:00. Si ha sido hoy, omítelo.`);
  const todayDate = nutritionDay(now, timezone).date;
  if (at.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) throw new RangeError(`performed_at (${performedAt}) está en el futuro y solo se registra ejercicio YA hecho. Hoy es ${todayDate}: omite performed_at si ha sido hoy, o corrige la fecha.`);
  const oldest = addDays(todayDate, -MANUAL_BACKDATE_DAYS);
  if (nutritionDay(at, timezone).date < oldest) throw new RangeError(`performed_at (${performedAt}) es demasiado antiguo: solo se puede registrar ejercicio de los últimos ${MANUAL_BACKDATE_DAYS} días (del ${oldest} a hoy, ${todayDate}). Comprueba la fecha con el usuario.`);
}

/** Añade un ejercicio del catálogo al final de una sesión existente (bloqueada mientras tanto). Las kcal, con el peso de la sesión. */
export async function addWorkoutEntry(userId: string, workoutId: string, raw: CatalogEntryInput): Promise<WorkoutDTO> {
  const e = CatalogEntryInputSchema.parse(raw);
  await prisma.$transaction(async (tx) => {
    const workout = await lockedWorkout(tx, userId, workoutId);
    if (!workout || !workout.entries.length) throw new NotFoundError('Sesión de ejercicio no encontrada');
    const exercise = await resolveExercise(tx, { exerciseId: e.exerciseId });
    const amount = { minutes: e.minutes ?? null, sets: e.sets ?? null, reps: e.reps ?? null };
    assertSessionDuration(sessionSeconds(workout.entries) + assertEntryDuration(exercise, amount));
    await tx.workoutEntry.create({
      data: { workoutId, exerciseId: exercise.id, ...amount, weightKg: e.weightKg ?? null, kcal: entryKcal(exercise, amount, workout.bodyWeightKg), position: Math.max(-1, ...workout.entries.map((x) => x.position)) + 1 },
    });
  });
  emitChange('exercise');
  return getWorkout(userId, workoutId);
}

/**
 * Quita un ejercicio de una sesión. Si era el último, la sesión se borra (marcada, con su entrada dentro, para poder
 * recuperarla con `restoreWorkout`) y se devuelve `workout: null`. Cuenta y borra con la sesión bloqueada: dos
 * borrados a la vez sobre una sesión de dos ejercicios no la dejan viva y vacía (el segundo ve que ya solo queda uno).
 */
export async function deleteWorkoutEntry(userId: string, entryId: string): Promise<{ workout: WorkoutDTO | null }> {
  const kept = await prisma.$transaction(async (tx) => {
    const { workout } = await lockedWorkoutOfEntry(tx, userId, entryId);
    if (workout.entries.length <= 1) {
      await tx.workout.update({ where: { id: workout.id }, data: { deletedAt: new Date(), clientRequestId: null } });
      return null;
    }
    await tx.workoutEntry.delete({ where: { id: entryId } });
    return workout.id;
  });
  emitChange('exercise');
  if (!kept) return { workout: null };
  // Si otro borrado simultáneo se ha llevado ya la sesión entera, la respuesta es la misma que si la hubiera borrado este.
  return { workout: await getWorkout(userId, kept).catch((e: unknown) => (e instanceof NotFoundError ? null : Promise.reject(e))) };
}

/**
 * Deshace un borrado de sesión (el «Deshacer» de la web). Solo las del propio usuario. Una rutina confirmada no se
 * recupera si ese día ya hay OTRA rutina confirmada viva (se habría vuelto a confirmar tras borrarla): ConflictError → 409.
 */
export async function restoreWorkout(userId: string, workoutId: string): Promise<WorkoutDTO> {
  await prisma.$transaction(async (tx) => {
    const deleted = await tx.workout.findFirst({ where: { id: workoutId, userId, deletedAt: { not: null }, entries: { some: {} } }, select: { source: true, localDate: true } });
    if (!deleted) throw new NotFoundError('No hay ninguna sesión borrada con ese id');
    if (deleted.source === 'ROUTINE') {
      const other = await tx.workout.findFirst({ where: { userId, localDate: deleted.localDate, source: 'ROUTINE', id: { not: workoutId }, ...ALIVE }, select: { id: true } });
      if (other) throw new ConflictError('Ese día ya hay otra rutina confirmada: no se puede recuperar esta. Borra antes la otra si quieres volver a esta.');
    }
    const { count } = await tx.workout.updateMany({ where: { id: workoutId, userId, deletedAt: { not: null } }, data: { deletedAt: null } });
    if (!count) throw new NotFoundError('No hay ninguna sesión borrada con ese id');
  });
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

/**
 * Lo que se enseña al tocar un músculo: cuándo se trabajó por última vez (de principal o de apoyo, en cualquier fecha
 * hasta `todayDate`) y los ejercicios del catálogo que lo tienen de principal, ordenados por `rankForMuscle` con lo que
 * esa persona ha hecho en 90 días (qué ejercicios y con qué material).
 */
export async function muscleFocus(userId: string, muscle: MuscleId, todayDate: string): Promise<MuscleFocusDTO> {
  const hasParts = partsOf(muscle).length > 0;
  const [catalog, recents, lastEntry, week] = await Promise.all([
    listExercises(),
    recentExercises(userId, 1000),
    prisma.workoutEntry.findFirst({
      where: { workout: { userId, deletedAt: null, localDate: { lte: todayDate } }, exercise: { stretch: false, OR: [{ primaryMuscles: { has: muscle } }, { secondaryMuscles: { has: muscle } }] } },
      orderBy: { workout: { localDate: 'desc' } }, select: { workout: { select: { localDate: true } } },
    }),
    hasParts ? listWorkouts(userId, addDays(todayDate, -6), todayDate) : Promise.resolve([]),
  ]);
  const lastOf = new Map(recents.map((r) => [r.exercise.id, r.last]));
  // El material «que usa» sale de lo que entrena, no de lo que estira (un estiramiento no dice nada del material).
  const ranked = rankForMuscle(catalog, muscle, new Set(lastOf.keys()), new Set(recents.filter((r) => !r.exercise.stretch).map((r) => r.exercise.equipment)));
  const suggest = (exercise: ExerciseDTO) => ({ exercise, reason: lastOf.has(exercise.id) ? 'usual' as const : 'primary' as const, last: lastOf.get(exercise.id) ?? null });
  const lastDate = lastEntry?.workout.localDate ?? null;
  const parts = hasParts ? partLoads(summaryEntries(week), muscle) : [];
  const leastFirst = [...parts].sort((a, b) => a.sets - b.sets).map((p) => p.part);
  // Lo que ya hace sigue delante; detrás, lo mejor de cada parte que eso no cubra.
  const strength = strengthFirst(ranked.filter((e) => !e.stretch), new Set(lastOf.keys()));
  const mine = strength.filter((e) => lastOf.has(e.id));
  const rest = coverParts(strength.filter((e) => !lastOf.has(e.id)), leastFirst.filter((p) => !mine.some((e) => e.parts.includes(p))));
  return {
    muscle, label: MUSCLE_LABEL[muscle], lastDate, daysSince: lastDate ? daysBetween(lastDate, todayDate) - 1 : null,
    parts,
    suggestions: [...mine, ...rest].map(suggest),
    partOrder: Object.fromEntries(partsOf(muscle).map((p) => [p, orderForPart([...mine, ...rest], p, new Set(lastOf.keys()))])),
    stretches: ranked.filter((e) => e.stretch && !e.warmup).map(suggest),
    warmups: ranked.filter((e) => e.warmup).map(suggest),
  };
}

/** Ids de sesiones y entradas de los últimos 7 días, para reparar los que el modelo copia mal (ver `meals.closestId`). */
export async function recentIds(userId: string): Promise<{ workoutIds: string[]; entryIds: string[] }> {
  const rows = await prisma.workout.findMany({
    where: { userId, ...ALIVE, performedAt: { gte: new Date(Date.now() - 7 * 86400_000) } }, select: { id: true, entries: { select: { id: true } } },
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

export const summaryEntries = (list: WorkoutDTO[]): EntryForSummary[] => list.flatMap((w) => w.entries.map((e) => ({
  kind: e.exercise.kind, primaryMuscles: e.exercise.primaryMuscles, secondaryMuscles: e.exercise.secondaryMuscles, minutes: e.minutes, sets: e.sets, kcal: e.kcal,
  stretch: e.exercise.stretch, parts: e.exercise.parts,
})));

/**
 * Reparto por grupo muscular del periodo que acaba en `endDate` (incluido): por defecto los últimos 7 días; también la
 * semana natural, 30 días o el mes natural. Trae las series del periodo anterior equivalente, para comparar.
 */
export async function weekExercise(userId: string, endDate: string, period: LoadPeriod = '7d'): Promise<WeeklyExerciseDTO> {
  const range = periodRange(period, endDate);
  const [workouts, previous] = await Promise.all([listWorkouts(userId, range.from, range.to), listWorkouts(userId, range.previousFrom, range.previousTo)]);
  const trained = workouts.filter((w) => w.entries.some((e) => !e.exercise.stretch)).length;
  return weeklySummary(summaryEntries(workouts), trained, range.from, range.to, { period, previous: summaryEntries(previous), previousFrom: range.previousFrom, previousTo: range.previousTo });
}
