// Lógica pura del asistente de rutinas: orden de la entrevista, cuerpo de la petición con valores de partida, textos
// de las respuestas, días y prioridades, propuesta → filas del editor y «cambiar por otro».
import { describe, expect, it } from 'vitest';
import { RoutineInputSchema, RoutinePlanInputSchema, type ExerciseDTO, type RoutinePlanDTO } from '@nutrition/shared';
import { rowsToRoutineInput } from '../lib/exerciseLogic';
import { answerText, isAnswered, nextStep, planToRows, spreadWeekdays, swapRow, toggleFocus, toggleWeekday, toPlanInput, WEEKS_OPTIONS, WIZARD_STEPS } from '../lib/routineWizardLogic';

const ex = (over: Partial<ExerciseDTO> & { id: string; name: string }): ExerciseDTO => ({
  kind: 'STRENGTH', met: 5, secondsPerRep: 3, primaryMuscles: [], secondaryMuscles: [], equipment: 'NONE', videoUrl: null, animation: null, source: 'CATALOG', parts: [], stretch: false, warmup: false, howTo: [], focus: [], ...over,
});
const flexiones = ex({ id: 'f', name: 'Flexiones' });
const press = ex({ id: 'p', name: 'Press de banca' });
const plancha = ex({ id: 'pl', name: 'Plancha', secondsPerRep: 1 });
const caminar = ex({ id: 'c', name: 'Caminar rápido', kind: 'CARDIO' });
const sets = (reps: number) => ({ minutes: null, sets: 3, reps, weightKg: null });
const plan: RoutinePlanDTO = {
  name: 'En forma · 2 días', notes: [],
  week: { sessions: 2, kcal: 300, cardioMinutes: 10, muscles: [], levels: {}, setsReference: { min: 10, max: 20 } },
  days: [
    { weekday: 4, title: 'Cuerpo entero', kcal: 100, levels: {}, items: [{ exercise: flexiones, ...sets(12), kcal: 20, alternatives: [{ exercise: press, ...sets(12) }, { exercise: plancha, ...sets(30) }] }] },
    { weekday: 1, title: 'Cuerpo entero', kcal: 200, levels: {}, items: [{ exercise: caminar, minutes: 10, sets: null, reps: null, weightKg: null, kcal: 50, alternatives: [] }] },
  ],
};

describe('entrevista', () => {
  it('va paso a paso y la prioridad vacía cuenta como respondida', () => {
    expect(nextStep({})).toBe('goal');
    expect(nextStep({ goal: 'fat' })).toBe('days');
    expect(nextStep({ goal: 'fat', weekdays: [] })).toBe('days');
    expect(nextStep({ goal: 'fat', weekdays: [1], place: 'gym', minutes: 20, level: 'mid' })).toBe('focus');
    expect(nextStep({ goal: 'fat', weekdays: [1], place: 'gym', minutes: 20, level: 'mid', focus: [] })).toBeNull();
    expect(isAnswered('focus', {})).toBe(false);
    expect(WIZARD_STEPS).toHaveLength(6);
  });

  it('la petición siempre es válida: lo que falta lleva el valor de partida', () => {
    expect(toPlanInput({})).toEqual({ goal: 'health', weekdays: [1, 3, 5], place: 'home', minutes: 40, level: 'beginner', focus: [] });
    const input = toPlanInput({ goal: 'muscle', weekdays: [5, 2], focus: ['pecho', 'gluteos', 'biceps', 'triceps'] });
    expect(input).toMatchObject({ goal: 'muscle', weekdays: [2, 5], focus: ['pecho', 'gluteos', 'biceps'] });
    expect(RoutinePlanInputSchema.safeParse(input).success).toBe(true);
    expect(RoutinePlanInputSchema.safeParse(toPlanInput({ weekdays: [] })).success).toBe(true);
  });

  it('las respuestas se leen en palabras', () => {
    expect(answerText('goal', { goal: 'fat' })).toBe('Perder grasa');
    expect(answerText('days', { weekdays: [5, 1] })).toBe('lunes, viernes');
    expect(answerText('days', { weekdays: [1, 2, 3, 4, 5, 6, 7] })).toBe('Todos los días');
    expect(answerText('minutes', { minutes: 20 })).toBe('Unos 20 minutos');
    expect(answerText('focus', { focus: [] })).toBe('Ninguno en especial');
    expect(answerText('focus', { focus: ['gluteos', 'pecho'] })).toBe('Glúteos, Pecho');
  });

  it('días repartidos, y marcar y desmarcar días y prioridades (tres como mucho)', () => {
    expect(spreadWeekdays(3)).toEqual([1, 3, 5]);
    expect(spreadWeekdays(4)).toEqual([1, 2, 4, 5]);
    expect(spreadWeekdays(99)).toHaveLength(7);
    expect(toggleWeekday([1, 5], 3)).toEqual([1, 3, 5]);
    expect(toggleWeekday([1, 3, 5], 3)).toEqual([1, 5]);
    expect(toggleFocus(['pecho', 'biceps', 'triceps'], 'gluteos')).toEqual(['pecho', 'biceps', 'triceps']);
    expect(toggleFocus(['pecho', 'biceps', 'triceps'], 'biceps')).toEqual(['pecho', 'triceps']);
  });

  it('la vigencia ofrece esta semana, varias o sin fin', () => {
    expect(WEEKS_OPTIONS.map((o) => o.weeks)).toEqual([1, 2, 4, 8, null]);
  });
});

describe('borrador', () => {
  it('la propuesta pasa a filas del editor y de ahí a un PUT válido', () => {
    const rows = planToRows(plan);
    expect(rows.map((r) => [r.weekday, r.exercise.name, r.sets, r.reps, r.minutes])).toEqual([[4, 'Flexiones', '3', '12', ''], [1, 'Caminar rápido', '', '', '10']]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(2);
    const result = rowsToRoutineInput(plan.name, rows);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(RoutineInputSchema.safeParse({ ...result.input, weeks: 1 }).success).toBe(true);
      expect(result.input.items[0]).toMatchObject({ weekday: 1, exerciseId: 'c', minutes: 10 });
    }
  });

  it('«cambiar por otro» recorre las alternativas y vuelve al principio, con la cantidad de cada uno', () => {
    const [row] = planToRows(plan);
    const second = swapRow(row!);
    expect(second).toMatchObject({ key: row!.key, weekday: 4, exercise: { name: 'Press de banca' }, sets: '3', reps: '12' });
    const third = swapRow(second);
    expect(third).toMatchObject({ exercise: { name: 'Plancha' }, reps: '30' }); // isométrico: sus segundos, no 12
    const back = swapRow(third);
    expect(back).toMatchObject({ exercise: { name: 'Flexiones' }, reps: '12' });
    expect(back.alternatives!.map((a) => a.exercise.name)).toEqual(['Press de banca', 'Plancha']);
    const lone = planToRows(plan)[1]!;
    expect(swapRow(lone)).toBe(lone); // sin alternativas no cambia
  });
});
