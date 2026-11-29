// Lógica pura del asistente de rutinas: los pasos de la entrevista, las respuestas (con valores de partida para poder
// enseñar una propuesta desde la primera), el paso de la propuesta a filas del editor, «cambiar por otro» y los textos
// de la vigencia. Sin React, con tests. La propuesta en sí la calcula el servidor (`POST /api/exercise/routine/plan`).
import { PLAN_GOAL_LABEL, PLAN_LEVEL_LABEL, PLAN_PLACE_LABEL, MUSCLE_LABEL, type MuscleId, type PlanGoal, type PlanLevel, type PlanMinutes, type PlanPlace, type RoutinePlanDTO, type RoutinePlanInput } from '@nutrition/shared';
import { WEEKDAYS, type RoutineRow } from './exerciseLogic';

export const WIZARD_STEPS = ['goal', 'days', 'place', 'minutes', 'level', 'focus'] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

export const WIZARD_QUESTION: Record<WizardStep, string> = {
  goal: '¿Qué buscas con el entrenamiento?',
  days: '¿Qué días puedes entrenar?',
  place: '¿Dónde vas a entrenar?',
  minutes: '¿Cuánto tiempo tienes cada día?',
  level: '¿Cuánta experiencia tienes?',
  focus: '¿Quieres dar prioridad a algún músculo? (hasta tres)',
};

/** Lo respondido hasta ahora: lo que falta va a `undefined`. */
export interface WizardAnswers {
  goal?: PlanGoal;
  weekdays?: number[];
  place?: PlanPlace;
  minutes?: PlanMinutes;
  level?: PlanLevel;
  focus?: MuscleId[];
}

/** Días repartidos con descanso entre medias para N días por semana (1 = lunes). */
export function spreadWeekdays(n: number): number[] {
  const table: Record<number, number[]> = { 1: [3], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6], 7: [1, 2, 3, 4, 5, 6, 7] };
  return table[Math.min(7, Math.max(1, Math.round(n)))]!;
}

/** Con qué se calcula la propuesta mientras faltan respuestas: lo más prudente (en casa, 40 min, empezando, L-X-V). */
export const WIZARD_DEFAULTS = { goal: 'health', weekdays: [1, 3, 5], place: 'home', minutes: 40, level: 'beginner', focus: [] } as const satisfies RoutinePlanInput;

/** Cuerpo de `POST /api/exercise/routine/plan`: lo respondido y, en lo que falta, los valores de partida. */
export function toPlanInput(a: WizardAnswers): RoutinePlanInput {
  return {
    goal: a.goal ?? WIZARD_DEFAULTS.goal,
    weekdays: a.weekdays?.length ? [...a.weekdays].sort((x, y) => x - y) : [...WIZARD_DEFAULTS.weekdays],
    place: a.place ?? WIZARD_DEFAULTS.place,
    minutes: a.minutes ?? WIZARD_DEFAULTS.minutes,
    level: a.level ?? WIZARD_DEFAULTS.level,
    focus: (a.focus ?? []).slice(0, 3),
  };
}

/** ¿Está respondido ese paso? (La prioridad vale vacía: «ninguno en especial».) */
export function isAnswered(step: WizardStep, a: WizardAnswers): boolean {
  if (step === 'days') return (a.weekdays?.length ?? 0) > 0;
  if (step === 'focus') return a.focus !== undefined;
  return a[step] !== undefined;
}

/** El primer paso sin responder, o null si la entrevista está completa. */
export const nextStep = (a: WizardAnswers): WizardStep | null => WIZARD_STEPS.find((s) => !isAnswered(s, a)) ?? null;

/** La respuesta de un paso en palabras, para el globo de la conversación. */
export function answerText(step: WizardStep, a: WizardAnswers): string {
  switch (step) {
    case 'goal': return a.goal ? PLAN_GOAL_LABEL[a.goal] : '';
    case 'days': {
      const days = [...(a.weekdays ?? [])].sort((x, y) => x - y);
      return days.length === 7 ? 'Todos los días' : days.map((d) => WEEKDAYS[d - 1]!.toLowerCase()).join(', ');
    }
    case 'place': return a.place ? PLAN_PLACE_LABEL[a.place] : '';
    case 'minutes': return a.minutes ? `Unos ${a.minutes} minutos` : '';
    case 'level': return a.level ? PLAN_LEVEL_LABEL[a.level] : '';
    case 'focus': return a.focus?.length ? a.focus.map((m) => MUSCLE_LABEL[m]).join(', ') : 'Ninguno en especial';
  }
}

/** Marca o desmarca un día; el resultado, ordenado. */
export function toggleWeekday(days: readonly number[], day: number): number[] {
  return (days.includes(day) ? days.filter((d) => d !== day) : [...days, day]).sort((x, y) => x - y);
}

/** Marca o desmarca un músculo a reforzar; con tres ya elegidos, uno nuevo no entra. */
export function toggleFocus(focus: readonly MuscleId[], muscle: MuscleId): MuscleId[] {
  if (focus.includes(muscle)) return focus.filter((m) => m !== muscle);
  return focus.length >= 3 ? [...focus] : [...focus, muscle];
}

const str = (n: number | null) => (n == null ? '' : String(n).replace('.', ','));

/** La propuesta como filas del editor de rutina (el borrador que se retoca), cada una con sus alternativas. */
export function planToRows(plan: RoutinePlanDTO): RoutineRow[] {
  return plan.days.flatMap((d) => d.items.map((i, idx): RoutineRow => ({
    key: `plan-${d.weekday}-${idx}-${i.exercise.id}`, weekday: d.weekday, exercise: i.exercise,
    minutes: str(i.minutes), sets: str(i.sets), reps: str(i.reps), weightKg: str(i.weightKg), alternatives: i.alternatives,
  })));
}

/**
 * «Cambiar por otro»: la fila pasa a su primera alternativa (con la cantidad propuesta para ella) y el ejercicio que
 * había se pone el último de la cola, así que tocar varias veces da la vuelta completa. Sin alternativas, no cambia.
 */
export function swapRow(row: RoutineRow): RoutineRow {
  const [next, ...rest] = row.alternatives ?? [];
  if (!next) return row;
  // El que sale se guarda con la cantidad que tenía en la fila (también si la persona la había retocado).
  const current = { exercise: row.exercise, minutes: numOrNull(row.minutes), sets: numOrNull(row.sets), reps: numOrNull(row.reps), weightKg: null };
  return {
    ...row, exercise: next.exercise, minutes: str(next.minutes), sets: str(next.sets), reps: str(next.reps), weightKg: '',
    alternatives: [...rest, current],
  };
}
const numOrNull = (t: string) => { const n = Number(t.replace(',', '.')); return t.trim() && Number.isFinite(n) ? n : null; };

/** Opciones de vigencia: semanas contando la actual; null = sin fecha de fin. */
export const WEEKS_OPTIONS: { weeks: number | null; label: string }[] = [
  { weeks: 1, label: 'Esta semana' }, { weeks: 2, label: '2 semanas' }, { weeks: 4, label: '4 semanas' }, { weeks: 8, label: '8 semanas' }, { weeks: null, label: 'Sin fin' },
];
