// Lógica pura de la sección «Ejercicio»: textos de cantidades y músculos, ejercicios del catálogo por músculo,
// escala de las barras de la semana y el borrador del editor de rutina (filas ↔ cuerpo del PUT). Sin React, con tests.
// Aquí no se calcula ni una kcal: eso lo hace `services/` y la web lo pinta.
import { MUSCLE_LABEL, type ExerciseAmount, type ExerciseDTO, type MuscleId, type RoutineDTO, type RoutineInput, type WorkoutDTO } from '@nutrition/shared';

const es = (n: number, digits = 1) => n.toLocaleString('es-ES', { maximumFractionDigits: digits });

export const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] as const;
/** 1 = lunes … 7 = domingo. */
export const weekdayName = (weekday: number) => WEEKDAYS[weekday - 1] ?? '';

/** «60 min», «3 × 15», «3 × 45 s» (isométricos: las repeticiones son segundos) y la carga si la hay: «3 × 12 · 20 kg». */
export function amountText(a: ExerciseAmount, exercise?: Pick<ExerciseDTO, 'secondsPerRep'>): string {
  const load = a.weightKg ? ` · ${es(a.weightKg)} kg` : '';
  if (a.minutes != null) return `${es(a.minutes)} min${load}`;
  if (a.sets != null && a.reps != null) return `${a.sets} × ${a.reps}${exercise?.secondsPerRep === 1 ? ' s' : ''}${load}`;
  return '—';
}

/** «hombros, pecho y tríceps», en minúsculas, para leerlo dentro de una frase. */
export function muscleNames(ids: readonly MuscleId[]): string {
  const names = ids.map((m) => MUSCLE_LABEL[m].toLowerCase());
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`;
}

export interface MuscleExercise {
  exercise: ExerciseDTO;
  /** `primary`: es uno de sus músculos principales; `secondary`: solo de apoyo. */
  role: 'primary' | 'secondary';
}

/** Ejercicios del catálogo que trabajan un músculo: primero los que lo tienen de principal, por nombre. */
export function exercisesForMuscle(catalog: readonly ExerciseDTO[], muscle: MuscleId, limit = 8): MuscleExercise[] {
  const byName = (a: ExerciseDTO, b: ExerciseDTO) => a.name.localeCompare(b.name, 'es');
  const primary = catalog.filter((e) => e.primaryMuscles.includes(muscle)).sort(byName);
  const secondary = catalog.filter((e) => !e.primaryMuscles.includes(muscle) && e.secondaryMuscles.includes(muscle)).sort(byName);
  return [...primary.map((exercise) => ({ exercise, role: 'primary' as const })), ...secondary.map((exercise) => ({ exercise, role: 'secondary' as const }))].slice(0, limit);
}

/** Busca en el catálogo sin distinguir mayúsculas ni tildes. Sin texto devuelve los primeros. */
export function searchExercises(catalog: readonly ExerciseDTO[], query: string, limit = 8): ExerciseDTO[] {
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const q = norm(query);
  const sorted = [...catalog].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return (q ? sorted.filter((e) => norm(e.name).includes(q)) : sorted).slice(0, limit);
}

/**
 * Escala de las barras de la semana (en % del ancho): caben la franja de referencia con algo de aire y la barra
 * más larga. Devuelve dónde empieza y cuánto ocupa la franja, y una función para el ancho de cada barra.
 */
export function weekBarScale(maxSets: number, ref: { min: number; max: number }) {
  const top = Math.max(ref.max * 1.25, maxSets, 1);
  const pct = (v: number) => Math.min(100, Math.max(0, (v / top) * 100));
  return { top, bandLeft: pct(ref.min), bandWidth: pct(ref.max) - pct(ref.min), width: pct };
}

/** Título de una sesión: «Rutina de hoy» si salió de confirmar la rutina; si no, sus ejercicios. */
export function workoutTitle(w: Pick<WorkoutDTO, 'source' | 'entries'>): string {
  const names = [...new Set(w.entries.map((e) => e.exercise.name))];
  if (!names.length) return 'Sesión sin ejercicios';
  return names.join(', ');
}

export const WORKOUT_SOURCE: Record<WorkoutDTO['source'], string> = { TEXT: 'por el chat', ROUTINE: 'rutina', MANUAL: 'a mano' };

/** Siguiente valor al tocar − o + en una corrección: los minutos van de 5 en 5; series y repeticiones, de 1 en 1. Mínimo 1. */
export function stepAmount(field: 'minutes' | 'sets' | 'reps', value: number, dir: 1 | -1): number {
  const step = field === 'minutes' ? 5 : 1;
  return Math.max(1, value + dir * step);
}

// ── Editor de rutina ─────────────────────────────────────────────────────────

/** Fila del editor: los números van como texto mientras se escriben. */
export interface RoutineRow {
  key: string;
  weekday: number;
  exercise: ExerciseDTO;
  minutes: string;
  sets: string;
  reps: string;
  weightKg: string;
}

const str = (n: number | null) => (n == null ? '' : String(n).replace('.', ','));

export function routineToRows(routine: RoutineDTO | null): RoutineRow[] {
  return (routine?.items ?? []).map((i) => ({
    key: i.id, weekday: i.weekday, exercise: i.exercise, minutes: str(i.minutes), sets: str(i.sets), reps: str(i.reps), weightKg: str(i.weightKg),
  }));
}

/** Fila nueva con una cantidad de partida razonable: 30 min de cardio o 3 × 12 de fuerza. */
export function newRoutineRow(weekday: number, exercise: ExerciseDTO, key: string): RoutineRow {
  return exercise.kind === 'CARDIO'
    ? { key, weekday, exercise, minutes: '30', sets: '', reps: '', weightKg: '' }
    : { key, weekday, exercise, minutes: '', sets: '3', reps: '12', weightKg: '' };
}

/** Las filas de cada día, de lunes (índice 0) a domingo (6), en el orden en que están. */
export function groupByWeekday<T extends { weekday: number }>(items: readonly T[]): T[][] {
  const days: T[][] = Array.from({ length: 7 }, () => []);
  for (const item of items) days[item.weekday - 1]?.push(item);
  return days;
}

const num = (text: string): number | null => {
  const t = text.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

/**
 * Cuerpo del `PUT /api/exercise/routine` a partir de las filas, o el primer fallo en palabras del usuario.
 * La validación de verdad es la del servidor; esto evita el viaje para lo evidente.
 */
export function rowsToRoutineInput(name: string, rows: readonly RoutineRow[]): { ok: true; input: RoutineInput } | { ok: false; error: string } {
  const title = name.trim();
  if (!title) return { ok: false, error: 'Ponle un nombre a la rutina.' };
  const items: RoutineInput['items'] = [];
  for (const day of groupByWeekday(rows)) {
    for (const r of day) {
      const where = `${r.exercise.name} (${weekdayName(r.weekday).toLowerCase()})`;
      const weightKg = num(r.weightKg);
      if (weightKg !== null && !(weightKg >= 0)) return { ok: false, error: `${where}: la carga no es un número válido.` };
      if (r.exercise.kind === 'CARDIO') {
        const minutes = num(r.minutes);
        if (minutes === null || !(minutes > 0)) return { ok: false, error: `${where}: indica los minutos.` };
        items.push({ weekday: r.weekday, exerciseId: r.exercise.id, minutes, weightKg });
      } else {
        const sets = num(r.sets);
        const reps = num(r.reps);
        if (sets === null || reps === null || !Number.isInteger(sets) || !Number.isInteger(reps) || sets <= 0 || reps <= 0) {
          return { ok: false, error: `${where}: indica series y repeticiones (números enteros).` };
        }
        items.push({ weekday: r.weekday, exerciseId: r.exercise.id, sets, reps, weightKg });
      }
    }
  }
  return { ok: true, input: { name: title, items } };
}
