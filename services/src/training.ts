// Resumen de entrenamiento para el coach: carga por músculo del periodo frente a su zona y al periodo anterior, si se
// progresa en cada ejercicio de fuerza, proteína en los días de fuerza, sueño, creatina y peso. Todo por código: el
// modelo solo lo interpreta (regla 2 del proyecto).
import type { ExerciseProgressDTO, LoadPeriod, TrainingSummaryDTO, WorkoutDTO } from '@nutrition/shared';
import { getProfile, proteinPerKg, strengthDaysPerWeek, trainsStrength } from './profile';
import { getRange } from './summaries';
import { addDays } from './time';
import { getGoal, listWeights } from './users';
import { wellbeingRange } from './wellbeing';
import { OPTIONAL_MUSCLES } from './exercise';
import { listWorkouts, weekExercise } from './workouts';

/** Cuánto hacia atrás se busca la sesión anterior de un ejercicio para comparar. */
export const PROGRESS_LOOKBACK_DAYS = 60;
/** Un día de fuerza «llega» a la proteína con el 90 % del objetivo (margen por la estimación de gramos). */
export const PROTEIN_ON_TARGET_SHARE = 0.9;

type Point = { date: string; sets: number; reps: number; weightKg: number | null };

/** Dónde cae un número de series respecto a la zona orientativa del periodo. */
export function zoneOf(sets: number, ref: { min: number; max: number }): 'none' | 'below' | 'in' | 'above' {
  if (sets <= 0) return 'none';
  return sets < ref.min ? 'below' : sets > ref.max ? 'above' : 'in';
}

/**
 * Progreso de un ejercicio entre dos sesiones: más carga es subir; con la misma carga (o sin carga), más repeticiones
 * totales (series × repeticiones) es subir. Lo contrario, bajar.
 */
export function trendOf(last: Point, previous: Point | null): ExerciseProgressDTO['trend'] {
  if (!previous) return 'new';
  const lw = last.weightKg ?? 0;
  const pw = previous.weightKg ?? 0;
  if (lw !== pw) return lw > pw ? 'up' : 'down';
  const lv = last.sets * last.reps;
  const pv = previous.sets * previous.reps;
  return lv > pv ? 'up' : lv < pv ? 'down' : 'same';
}

/**
 * Progreso por ejercicio de fuerza (cálculo puro). De cada día se toma la mejor entrada del ejercicio (más carga y, a
 * igualdad, más repeticiones totales). Solo salen los ejercicios hechos desde `periodFrom`; la sesión anterior puede
 * ser de antes. Primero los que más sesiones tienen.
 */
export function exerciseProgress(workouts: WorkoutDTO[], periodFrom: string): ExerciseProgressDTO[] {
  const byExercise = new Map<string, { name: string; days: Map<string, Point> }>();
  for (const w of workouts) {
    for (const e of w.entries) {
      if (e.sets == null || e.reps == null || e.exercise.stretch) continue; // estirar no es progreso de fuerza
      const point: Point = { date: w.localDate, sets: e.sets, reps: e.reps, weightKg: e.weightKg };
      const slot = byExercise.get(e.exercise.id) ?? { name: e.exercise.name, days: new Map<string, Point>() };
      const seen = slot.days.get(w.localDate);
      const better = !seen || (point.weightKg ?? 0) > (seen.weightKg ?? 0) || ((point.weightKg ?? 0) === (seen.weightKg ?? 0) && point.sets * point.reps > seen.sets * seen.reps);
      if (better) slot.days.set(w.localDate, point);
      byExercise.set(e.exercise.id, slot);
    }
  }
  const out: ExerciseProgressDTO[] = [];
  for (const { name, days } of byExercise.values()) {
    const points = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
    const last = points.at(-1)!;
    if (last.date < periodFrom) continue;
    const previous = points.at(-2) ?? null;
    out.push({ exercise: name, sessions: points.filter((p) => p.date >= periodFrom).length, last, previous, trend: trendOf(last, previous) });
  }
  return out.sort((a, b) => b.sessions - a.sessions || a.exercise.localeCompare(b.exercise));
}

/** Resumen de entrenamiento del periodo que acaba en `endDate` (por defecto, los últimos 7 días). */
export async function getTrainingSummary(userId: string, endDate: string, period: LoadPeriod = '7d'): Promise<TrainingSummaryDTO> {
  const load = await weekExercise(userId, endDate, period);
  const [history, card, goal, perWeek, days, wellbeing, weights] = await Promise.all([
    listWorkouts(userId, addDays(load.from, -PROGRESS_LOOKBACK_DAYS), endDate),
    getProfile(userId), getGoal(userId), strengthDaysPerWeek(userId),
    getRange(userId, endDate, load.days), wellbeingRange(userId, load.from, load.to), listWeights(userId, endDate, 30),
  ]);
  const inPeriod = history.filter((w) => w.localDate >= load.from);
  const strengthDates = new Set(inPeriod.filter((w) => w.entries.some((e) => e.sets != null && !e.exercise.stretch)).map((w) => w.localDate));
  const logged = days.filter((d) => strengthDates.has(d.date) && d.mealCount > 0);
  const goalType = card.goalType ?? 'MAINTAIN';
  const perKg = proteinPerKg(goalType, perWeek);
  const first = weights[0];
  const latest = weights.at(-1);
  return {
    from: load.from, to: load.to, days: load.days, sessions: load.sessions, strengthDays: strengthDates.size, cardioMinutes: load.cardioMinutes, kcal: load.kcal,
    setsReference: load.setsReference,
    muscles: load.muscles.map((m) => ({ ...m, previousSets: load.previousSets[m.muscle] ?? 0, zone: zoneOf(m.sets, load.setsReference) })).filter((m) => m.sets > 0 || !OPTIONAL_MUSCLES.has(m.muscle)),
    leastWorked: load.leastWorked,
    progress: exerciseProgress(history, load.from),
    protein: {
      perKgTarget: perKg, strengthTraining: trainsStrength(perWeek), targetG: card.weightKg ? Math.round(card.weightKg * perKg) : null, goalG: goal.proteinG,
      strengthDaysLogged: logged.length, strengthDaysOnTarget: logged.filter((d) => d.proteinG >= goal.proteinG * PROTEIN_ON_TARGET_SHARE).length,
      avgOnStrengthDaysG: logged.length ? Math.round(logged.reduce((s, d) => s + d.proteinG, 0) / logged.length) : null,
    },
    sleep: wellbeing.sleep,
    creatine: { daysTaken: wellbeing.supplementDays.creatina ?? 0, days: load.days },
    weight: { latestKg: latest?.weightKg ?? null, changeKg: latest && first && first.date !== latest.date ? Math.round((latest.weightKg - first.weightKg) * 10) / 10 : null, fromDate: first && latest && first.date !== latest.date ? first.date : null },
  };
}
