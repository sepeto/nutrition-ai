// Cálculo de ejercicio PURO (sin base de datos ni LLM): kcal por fórmula fija, músculos trabajados, reparto semanal
// por grupo muscular y objetivo del día ajustado. Todo número de ejercicio que ve el usuario sale de aquí.
import { MUSCLE_LABEL, MUSCLES, type Macros, type MuscleId, type WeeklyExerciseDTO } from '@nutrition/shared';

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Peso que se supone cuando el usuario no ha anotado ninguno (y se avisa con `weightAssumed`). */
export const DEFAULT_BODY_WEIGHT_KG = 70;
export const DEFAULT_SECONDS_PER_REP = 3;
/** Descanso entre series y su intensidad (estar de pie, moverse un poco). */
export const REST_SECONDS_BETWEEN_SETS = 60;
export const REST_MET = 2;
/** Un MET estimado por el modelo se acota a este rango (1,5 = casi reposo; 16 = correr a 16 km/h). */
export const MET_MIN = 1.5;
export const MET_MAX = 16;
/**
 * Parte de las kcal de ejercicio que sube el objetivo de kcal del día. La MITAD y no todo: las estimaciones de gasto
 * (MET, relojes, máquinas) tienden a pasarse, y devolverse el 100 % se come el déficit de quien quiere perder.
 */
export const EXERCISE_GOAL_SHARE = 0.5;
/** Zona orientativa de series semanales por grupo muscular. */
export const WEEKLY_SETS_REFERENCE = { min: 10, max: 20 };
/** Una serie cuenta entera para el músculo principal y media para el de apoyo. */
const SECONDARY_SET_WEIGHT = 0.5;

export const clampMet = (met: number) => Math.min(MET_MAX, Math.max(MET_MIN, met));

/**
 * kcal NETAS por tiempo: lo que se gasta POR ENCIMA del reposo, (MET − 1) × kg × horas. En neto para poder sumarlo
 * al gasto base (que ya incluye el reposo de esas horas) sin contarlo dos veces.
 */
export function timeKcal(met: number, bodyKg: number, minutes: number): number {
  return Math.max(0, met - 1) * bodyKg * (minutes / 60);
}

/**
 * kcal netas de series × repeticiones: el tiempo activo (series × reps × segundos por rep) a la intensidad del
 * ejercicio, más los descansos entre series ((series − 1) × 60 s) a MET 2. La carga levantada no entra.
 */
export function setsKcal(met: number, bodyKg: number, sets: number, reps: number, secondsPerRep = DEFAULT_SECONDS_PER_REP): number {
  const activeHours = (sets * reps * secondsPerRep) / 3600;
  const restHours = (Math.max(0, sets - 1) * REST_SECONDS_BETWEEN_SETS) / 3600;
  return Math.max(0, met - 1) * bodyKg * activeHours + (REST_MET - 1) * bodyKg * restHours;
}

/** kcal netas de una entrada, redondeadas a 1 decimal: por minutos si los trae; si no, por series × repeticiones. */
export function entryKcal(
  exercise: { met: number; secondsPerRep: number },
  amount: { minutes?: number | null; sets?: number | null; reps?: number | null },
  bodyKg: number,
): number {
  if (amount.minutes != null) return r1(timeKcal(exercise.met, bodyKg, amount.minutes));
  if (amount.sets != null && amount.reps != null) return r1(setsKcal(exercise.met, bodyKg, amount.sets, amount.reps, exercise.secondsPerRep));
  throw new RangeError('Indica minutos, o bien series y repeticiones');
}

/** Solo los ids de la lista cerrada, sin repetir y en el orden de MUSCLES. */
export function cleanMuscles(list: readonly string[]): MuscleId[] {
  const set = new Set(list);
  return MUSCLES.filter((m) => set.has(m));
}

/** Músculos trabajados por un conjunto de ejercicios. Un músculo que es principal en alguno no se repite como apoyo. */
export function musclesWorked(exercises: { primaryMuscles: readonly string[]; secondaryMuscles: readonly string[] }[]): { primaryMuscles: MuscleId[]; secondaryMuscles: MuscleId[] } {
  const primary = cleanMuscles(exercises.flatMap((e) => e.primaryMuscles));
  const secondary = cleanMuscles(exercises.flatMap((e) => e.secondaryMuscles)).filter((m) => !primary.includes(m));
  return { primaryMuscles: primary, secondaryMuscles: secondary };
}

export interface EntryForSummary {
  kind: 'CARDIO' | 'STRENGTH';
  primaryMuscles: readonly string[];
  secondaryMuscles: readonly string[];
  minutes: number | null;
  sets: number | null;
  kcal: number;
}

/**
 * Reparto de un periodo por grupo muscular: 1 por serie al músculo principal y 0,5 al de apoyo. El cardio va aparte,
 * en minutos. El menos trabajado es el de menos series (a igualdad, el primero de MUSCLES); sin series, no hay.
 */
export function weeklySummary(entries: EntryForSummary[], sessions: number, from: string, to: string): WeeklyExerciseDTO {
  const sets = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<MuscleId, number>;
  let cardioMinutes = 0;
  let kcal = 0;
  for (const e of entries) {
    kcal += e.kcal;
    if (e.kind === 'CARDIO' && e.minutes != null) cardioMinutes += e.minutes;
    if (e.sets == null) continue;
    const primary = cleanMuscles(e.primaryMuscles);
    for (const m of primary) sets[m] += e.sets;
    for (const m of cleanMuscles(e.secondaryMuscles)) if (!primary.includes(m)) sets[m] += e.sets * SECONDARY_SET_WEIGHT;
  }
  const muscles = MUSCLES.map((m) => ({ muscle: m, label: MUSCLE_LABEL[m], sets: sets[m] }));
  const anySets = muscles.some((m) => m.sets > 0);
  const leastWorked = anySets ? muscles.reduce((least, m) => (m.sets < least.sets ? m : least)).muscle : null;
  return { from, to, sessions, kcal: r1(kcal), cardioMinutes: r1(cardioMinutes), muscles, leastWorked, setsReference: WEEKLY_SETS_REFERENCE };
}

/** Objetivo del día: el base con las kcal subidas en la mitad del ejercicio registrado. Los macros no cambian. */
export function adjustedGoal(goal: Macros, exerciseKcal: number): Macros {
  return { ...goal, kcal: goal.kcal + Math.round(exerciseKcal * EXERCISE_GOAL_SHARE) };
}

/** Día de la semana de una fecha AAAA-MM-DD: 1 = lunes … 7 = domingo. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
}
