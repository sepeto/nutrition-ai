// Lógica pura de la sección Ejercicio: textos de cantidades y músculos, catálogo por músculo, escala de barras
// y el paso de las filas del editor de rutina al cuerpo del PUT.
import { describe, expect, it } from 'vitest';
import { RoutineInputSchema, type ExerciseDTO, type RoutineDTO } from '@nutrition/shared';
import {
  amountText, exercisesForMuscle, groupByWeekday, muscleNames, newRoutineRow, routineToRows, rowsToRoutineInput, searchExercises, stepAmount,
  weekBarScale, weekdayName, workoutTitle,
} from '../lib/exerciseLogic';

const ex = (over: Partial<ExerciseDTO> & { id: string; name: string }): ExerciseDTO => ({
  kind: 'STRENGTH', met: 5, secondsPerRep: 3, primaryMuscles: [], secondaryMuscles: [], equipment: 'NONE', videoUrl: null, source: 'CATALOG', ...over,
});
const flexiones = ex({ id: 'f', name: 'Flexiones', primaryMuscles: ['pecho', 'triceps'], secondaryMuscles: ['hombros'] });
const press = ex({ id: 'p', name: 'Press de hombros', primaryMuscles: ['hombros'], secondaryMuscles: ['triceps'], equipment: 'DUMBBELLS' });
const boxeo = ex({ id: 'b', name: 'Boxeo', kind: 'CARDIO', primaryMuscles: ['hombros'], secondaryMuscles: ['pecho'] });
const plancha = ex({ id: 'pl', name: 'Plancha', secondsPerRep: 1, primaryMuscles: ['abdominales'] });
const catalog = [press, flexiones, boxeo, plancha];

describe('textos', () => {
  it('cantidad: minutos, series × reps, segundos en isométricos y carga', () => {
    expect(amountText({ minutes: 60, sets: null, reps: null, weightKg: null })).toBe('60 min');
    expect(amountText({ minutes: null, sets: 3, reps: 15, weightKg: null }, flexiones)).toBe('3 × 15');
    expect(amountText({ minutes: null, sets: 3, reps: 45, weightKg: null }, plancha)).toBe('3 × 45 s');
    expect(amountText({ minutes: null, sets: 3, reps: 12, weightKg: 12.5 }, press)).toBe('3 × 12 · 12,5 kg');
    expect(amountText({ minutes: null, sets: null, reps: null, weightKg: null })).toBe('—');
  });

  it('músculos en una frase y días de la semana', () => {
    expect(muscleNames([])).toBe('');
    expect(muscleNames(['pecho'])).toBe('pecho');
    expect(muscleNames(['hombros', 'pecho', 'triceps'])).toBe('hombros, pecho y tríceps');
    expect(weekdayName(1)).toBe('Lunes');
    expect(weekdayName(7)).toBe('Domingo');
  });

  it('título de una sesión: sus ejercicios, sin repetir', () => {
    const entry = (exercise: ExerciseDTO) => ({ id: exercise.id, exercise, kcal: 1, minutes: null, sets: 1, reps: 1, weightKg: null });
    expect(workoutTitle({ source: 'TEXT', entries: [entry(boxeo), entry(flexiones), entry(flexiones)] })).toBe('Boxeo, Flexiones');
    expect(workoutTitle({ source: 'TEXT', entries: [] })).toBe('Sesión sin ejercicios');
  });
});

describe('catálogo', () => {
  it('por músculo: primero los que lo tienen de principal, luego los de apoyo', () => {
    expect(exercisesForMuscle(catalog, 'hombros').map((e) => [e.exercise.name, e.role])).toEqual([
      ['Boxeo', 'primary'], ['Press de hombros', 'primary'], ['Flexiones', 'secondary'],
    ]);
    expect(exercisesForMuscle(catalog, 'hombros', 2)).toHaveLength(2);
    expect(exercisesForMuscle(catalog, 'gemelos')).toEqual([]);
  });

  it('buscador sin tildes ni mayúsculas', () => {
    expect(searchExercises(catalog, 'PRESS').map((e) => e.name)).toEqual(['Press de hombros']);
    expect(searchExercises(catalog, '').map((e) => e.name)).toEqual(['Boxeo', 'Flexiones', 'Plancha', 'Press de hombros']);
    expect(searchExercises(catalog, 'zzz')).toEqual([]);
  });
});

describe('barras de la semana', () => {
  it('la escala deja sitio a la franja y a la barra más larga', () => {
    const s = weekBarScale(6, { min: 10, max: 20 });
    expect(s.top).toBe(25);
    expect(s.bandLeft).toBe(40);
    expect(s.bandWidth).toBe(40);
    expect(s.width(12.5)).toBe(50);
    expect(weekBarScale(50, { min: 10, max: 20 }).width(50)).toBe(100);
    expect(weekBarScale(0, { min: 0, max: 0 }).width(0)).toBe(0);
  });

  it('pasos de corrección: minutos de 5 en 5, series de 1 en 1, nunca menos de 1', () => {
    expect(stepAmount('minutes', 30, 1)).toBe(35);
    expect(stepAmount('minutes', 3, -1)).toBe(1);
    expect(stepAmount('sets', 3, -1)).toBe(2);
    expect(stepAmount('reps', 1, -1)).toBe(1);
  });
});

describe('editor de rutina', () => {
  const routine: RoutineDTO = {
    id: 'r', name: 'Casa', updatedAt: '2026-11-28T10:00:00Z',
    items: [
      { id: 'i1', weekday: 1, exercise: flexiones, minutes: null, sets: 3, reps: 15, weightKg: null },
      { id: 'i2', weekday: 6, exercise: boxeo, minutes: 60, sets: null, reps: null, weightKg: null },
      { id: 'i3', weekday: 1, exercise: press, minutes: null, sets: 3, reps: 12, weightKg: 7.5 },
    ],
  };

  it('rutina → filas → cuerpo del PUT, válido para el esquema del servidor', () => {
    const rows = routineToRows(routine);
    expect(rows[2]).toMatchObject({ key: 'i3', sets: '3', reps: '12', weightKg: '7,5', minutes: '' });
    expect(groupByWeekday(rows).map((d) => d.length)).toEqual([2, 0, 0, 0, 0, 1, 0]);
    const out = rowsToRoutineInput(' Casa ', rows);
    expect(out).toEqual({ ok: true, input: { name: 'Casa', items: [
      { weekday: 1, exerciseId: 'f', sets: 3, reps: 15, weightKg: null },
      { weekday: 1, exerciseId: 'p', sets: 3, reps: 12, weightKg: 7.5 },
      { weekday: 6, exerciseId: 'b', minutes: 60, weightKg: null },
    ] } });
    expect(RoutineInputSchema.safeParse(out.ok && out.input).success).toBe(true);
    expect(routineToRows(null)).toEqual([]);
  });

  it('fila nueva con cantidad de partida según el tipo', () => {
    expect(newRoutineRow(3, boxeo, 'k')).toMatchObject({ weekday: 3, minutes: '30', sets: '', reps: '' });
    expect(newRoutineRow(3, flexiones, 'k')).toMatchObject({ minutes: '', sets: '3', reps: '12', weightKg: '' });
  });

  it('avisa de lo evidente antes de ir al servidor', () => {
    const row = newRoutineRow(2, flexiones, 'k');
    expect(rowsToRoutineInput('', [row])).toEqual({ ok: false, error: 'Ponle un nombre a la rutina.' });
    expect(rowsToRoutineInput('R', [{ ...row, reps: '' }])).toMatchObject({ ok: false, error: expect.stringContaining('Flexiones (martes)') });
    expect(rowsToRoutineInput('R', [{ ...row, sets: '2,5' }]).ok).toBe(false);
    expect(rowsToRoutineInput('R', [{ ...row, weightKg: 'abc' }]).ok).toBe(false);
    expect(rowsToRoutineInput('R', [{ ...newRoutineRow(2, boxeo, 'c'), minutes: '0' }]).ok).toBe(false);
    expect(rowsToRoutineInput('R', [])).toEqual({ ok: true, input: { name: 'R', items: [] } });
  });
});
