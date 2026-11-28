// Cálculo puro de ejercicio: fórmula de kcal (cardio y fuerza, valores concretos), músculos, reparto semanal,
// objetivo del día ajustado, balance de energía y coherencia del catálogo base que se siembra.
import { describe, expect, it } from 'vitest';
import { MUSCLES } from '@nutrition/shared';
import { EXERCISES } from '../../database/prisma/exercises';
import { exercise, profile } from '../src/index';

describe('kcal por fórmula fija (netas)', () => {
  it('cardio: (MET − 1) × kg × horas', () => {
    expect(exercise.entryKcal({ met: 7.8, secondsPerRep: 3 }, { minutes: 60 }, 80)).toBe(544); // 6,8 × 80 × 1
    expect(exercise.entryKcal({ met: 7.5, secondsPerRep: 3 }, { minutes: 45 }, 70)).toBe(341.3); // 6,5 × 70 × 0,75
    expect(exercise.entryKcal({ met: 1, secondsPerRep: 3 }, { minutes: 60 }, 80)).toBe(0); // en reposo no hay gasto neto
  });

  it('fuerza: tiempo activo a la intensidad del ejercicio + descansos a MET 2', () => {
    // 3 × 15 flexiones a 3 s = 135 s activos → 7 × 80 × 0,0375 = 21; 2 descansos de 60 s → 1 × 80 × (120/3600) = 2,67
    expect(exercise.entryKcal({ met: 8, secondsPerRep: 3 }, { sets: 3, reps: 15 }, 80)).toBe(23.7);
    // Plancha 3 × 45 s (isométrico: 1 s por «rep») = 135 s → 2,8 × 80 × 0,0375 = 8,4; + 2,67 de descansos
    expect(exercise.entryKcal({ met: 3.8, secondsPerRep: 1 }, { sets: 3, reps: 45 }, 80)).toBe(11.1);
    // Una sola serie no tiene descanso
    expect(exercise.entryKcal({ met: 8, secondsPerRep: 3 }, { sets: 1, reps: 20 }, 60)).toBe(7); // 7 × 60 × (60/3600)
  });

  it('una entrada sin minutos ni series × repeticiones no se calcula', () => {
    expect(() => exercise.entryKcal({ met: 5, secondsPerRep: 3 }, { sets: 3 }, 70)).toThrow(RangeError);
  });

  it('el MET estimado se acota entre 1,5 y 16', () => {
    expect([0.5, 6, 40].map(exercise.clampMet)).toEqual([1.5, 6, 16]);
  });
});

describe('músculos y reparto semanal', () => {
  const pushups = { kind: 'STRENGTH' as const, primaryMuscles: ['pecho', 'triceps'], secondaryMuscles: ['hombros', 'abdominales'] };
  const press = { kind: 'STRENGTH' as const, primaryMuscles: ['hombros'], secondaryMuscles: ['triceps', 'inventado'] };
  const boxing = { kind: 'CARDIO' as const, primaryMuscles: ['hombros'], secondaryMuscles: ['abdominales'] };

  it('un músculo principal no se repite como apoyo; lo que no está en la lista se descarta', () => {
    expect(exercise.musclesWorked([pushups, press])).toEqual({ primaryMuscles: ['pecho', 'hombros', 'triceps'], secondaryMuscles: ['abdominales'] });
    expect(exercise.musclesWorked([])).toEqual({ primaryMuscles: [], secondaryMuscles: [] });
  });

  it('series por músculo: 1 al principal y 0,5 al de apoyo; cardio aparte en minutos', () => {
    const w = exercise.weeklySummary([
      { ...pushups, minutes: null, sets: 3, kcal: 23.7 },
      { ...press, minutes: null, sets: 4, kcal: 20 },
      { ...boxing, minutes: 60, sets: null, kcal: 544 },
    ], 2, '2026-11-22', '2026-11-28');
    const sets = Object.fromEntries(w.muscles.map((m) => [m.muscle, m.sets]));
    expect(w.muscles.map((m) => m.muscle)).toEqual([...MUSCLES]);
    expect(sets).toMatchObject({ pecho: 3, triceps: 5, hombros: 5.5, abdominales: 1.5, dorsales: 0 });
    expect(w).toMatchObject({ sessions: 2, cardioMinutes: 60, kcal: 587.7, from: '2026-11-22', to: '2026-11-28', setsReference: { min: 10, max: 20 } });
    expect(w.leastWorked).toBe('biceps'); // el primero de la lista con 0 series
    expect(w.levels).toMatchObject({ pecho: 1, hombros: 3, biceps: 0 }); // 3 → poco; 5,5 + 60/10 → mucho
    expect(Object.keys(w.levels)).toHaveLength(13);
    expect(w.muscles.find((m) => m.muscle === 'gluteos')!.label).toBe('Glúteos');
  });

  it('carga por músculo: series, minutos de cardio y nivel 0-3 para el mapa (día y semana)', () => {
    const entries = [{ ...pushups, minutes: null, sets: 3 }, { ...boxing, minutes: 60, sets: null }];
    const day = Object.fromEntries(exercise.muscleLoads(entries, 'day').map((m) => [m.muscle, m]));
    expect(exercise.muscleLoads(entries, 'day').map((m) => m.muscle)).toEqual([...MUSCLES]);
    expect(day.pecho).toEqual({ muscle: 'pecho', label: 'Pecho', sets: 3, cardioMinutes: 0, level: 2 }); // 3 series → medio
    expect(day.hombros).toMatchObject({ sets: 1.5, cardioMinutes: 60, level: 3 }); // 1,5 + 60/10 = 7,5 → mucho
    expect(day.abdominales).toMatchObject({ sets: 1.5, cardioMinutes: 30, level: 2 }); // 1,5 + 3 = 4,5
    expect(day.gemelos).toMatchObject({ sets: 0, cardioMinutes: 0, level: 0 });
    // La semana se mide con su zona: por debajo de 5 poco, de 5 a 10 medio, desde 10 (mínimo de la zona) mucho.
    const week = Object.fromEntries(exercise.muscleLoads(entries, 'week').map((m) => [m.muscle, m.level]));
    expect(week).toMatchObject({ pecho: 1, hombros: 2, abdominales: 1, gemelos: 0 });
    expect(exercise.muscleLoads([{ ...pushups, minutes: null, sets: 10 }], 'week').find((m) => m.muscle === 'pecho')!.level).toBe(3);
    expect(exercise.muscleLoads([{ ...pushups, minutes: null, sets: 1 }], 'day').find((m) => m.muscle === 'hombros')).toMatchObject({ sets: 0.5, level: 1 });
  });

  it('sin ninguna serie no hay «menos trabajado»', () => {
    expect(exercise.weeklySummary([{ ...boxing, minutes: 30, sets: null, kcal: 200 }], 1, 'a', 'b').leastWorked).toBeNull();
  });

  it('día de la semana: 1 = lunes … 7 = domingo', () => {
    expect(['2026-11-23', '2026-11-28', '2026-11-29'].map(exercise.weekdayOf)).toEqual([1, 6, 7]);
  });
});

describe('objetivo del día y balance de energía', () => {
  it('el ejercicio sube las kcal del objetivo a la mitad y no toca los macros', () => {
    const goal = { kcal: 2200, proteinG: 150, carbsG: 230, fatG: 70 };
    expect(exercise.adjustedGoal(goal, 487)).toEqual({ kcal: 2444, proteinG: 150, carbsG: 230, fatG: 70 }); // + 243,5 → 244
    expect(exercise.adjustedGoal(goal, 0)).toEqual(goal);
  });

  const card = { weightKg: 80, heightCm: 180, age: 30, sex: 'MALE' as const, activityLevel: 'LIGHT' as const };

  it('con la ficha completa: basal + movimiento diario + ejercicio, y balance', () => {
    expect(profile.computeEnergy(card, 2100.4, 544)).toEqual({
      eatenKcal: 2100, bmrKcal: 1780, dailyMovementKcal: 668, // 1780 × 0,375 = 667,5
      exerciseKcal: 544, totalExpenditureKcal: 2992, balanceKcal: -892, missing: [],
    });
  });

  it('con la ficha incompleta dice qué falta en vez de inventar', () => {
    expect(profile.computeEnergy({ ...card, weightKg: null, sex: null }, 1500, 300)).toEqual({
      eatenKcal: 1500, bmrKcal: null, dailyMovementKcal: null, exerciseKcal: 300, totalExpenditureKcal: null, balanceKcal: null, missing: ['peso', 'sexo'],
    });
    const noActivity = profile.computeEnergy({ ...card, activityLevel: null }, 1500, 0);
    expect(noActivity).toMatchObject({ bmrKcal: 1780, dailyMovementKcal: null, totalExpenditureKcal: null, balanceKcal: null, missing: ['nivel de actividad'] });
  });
});

describe('ejercicios sugeridos para un músculo', () => {
  const e = (id: string, name: string, primaryMuscles: string[], equipment: string, animation: string | null = null) => ({ id, name, primaryMuscles, equipment, animation });
  const catalog = [
    e('banca', 'Press de banca', ['pecho'], 'GYM', 'benchpress'), e('fondos', 'Fondos', ['triceps', 'pecho'], 'NONE'), e('flex', 'Flexiones', ['pecho', 'triceps'], 'NONE', 'pushup'),
    e('mancu', 'Press con mancuernas', ['pecho'], 'DUMBBELLS'), e('curl', 'Curl', ['biceps'], 'DUMBBELLS', 'curl'),
  ];
  const ids = (list: { id: string }[]) => list.map((x) => x.id);

  it('solo los que lo tienen de principal; sin historial, primero peso corporal y con animación', () => {
    expect(ids(exercise.rankForMuscle(catalog, 'pecho', new Set(), new Set()))).toEqual(['flex', 'fondos', 'banca', 'mancu']);
    expect(exercise.rankForMuscle(catalog, 'gemelos', new Set(), new Set())).toEqual([]);
  });

  it('lo que ya haces va delante, y después lo del material que usas', () => {
    expect(ids(exercise.rankForMuscle(catalog, 'pecho', new Set(['mancu']), new Set(['DUMBBELLS', 'GYM'])))).toEqual(['mancu', 'banca', 'flex', 'fondos']);
  });
});

describe('catálogo base de ejercicios', () => {
  it('unos 40 ejercicios, sin nombres repetidos, con músculos de la lista cerrada y MET razonable', () => {
    expect(EXERCISES.length).toBeGreaterThanOrEqual(40);
    expect(new Set(EXERCISES.map((e) => e.name.toLowerCase())).size).toBe(EXERCISES.length);
    for (const e of EXERCISES) {
      expect([...e.primary, ...e.secondary].filter((m) => !(MUSCLES as readonly string[]).includes(m)), e.name).toEqual([]);
      expect(e.met, e.name).toBeGreaterThanOrEqual(exercise.MET_MIN);
      expect(e.met, e.name).toBeLessThanOrEqual(exercise.MET_MAX);
      if (e.kind === 'STRENGTH') expect(e.primary.length, e.name).toBeGreaterThan(0);
    }
  });
});
