// Cálculo puro de ejercicio: fórmula de kcal (cardio y fuerza, valores concretos), músculos, reparto semanal,
// objetivo del día ajustado, balance de energía y coherencia del catálogo base que se siembra.
import { describe, expect, it } from 'vitest';
import { MUSCLE_PART_IDS, MUSCLE_PARTS, MUSCLES, animationFor, muscleOfPart } from '@nutrition/shared';
import { HOW_TO } from '../../database/prisma/exerciseHowTo';
import { SUPPORT_PARTS } from '../../database/prisma/exerciseSupportParts';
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
    expect(Object.keys(w.levels)).toHaveLength(MUSCLES.length);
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
  const e = (id: string, name: string, primaryMuscles: string[], equipment: string, animation: string | null = null, kind = 'STRENGTH') => ({ id, name, primaryMuscles, equipment, animation, kind });
  const catalog = [
    e('banca', 'Press de banca', ['pecho'], 'GYM', 'benchpress'), e('fondos', 'Fondos', ['triceps', 'pecho'], 'NONE'), e('flex', 'Flexiones', ['pecho', 'triceps'], 'NONE', 'pushup'),
    e('mancu', 'Press con mancuernas', ['pecho'], 'DUMBBELLS'), e('curl', 'Curl', ['biceps'], 'DUMBBELLS', 'curl'),
  ];
  const ids = (list: { id: string }[]) => list.map((x) => x.id);

  it('solo los que lo tienen de principal; sin historial, primero peso corporal y lo específico del músculo; la animación solo desempata', () => {
    // En casa pesa más que la animación: los fondos (en casa, sin animación) van antes que el press de banca (gimnasio, animado).
    expect(ids(exercise.rankForMuscle(catalog, 'pecho', new Set(), new Set()))).toEqual(['flex', 'fondos', 'banca', 'mancu']);
    // Un puente (específico) va antes que una sentadilla animada (reparte con el cuádriceps).
    const legs = [e('sent', 'Sentadillas', ['cuadriceps', 'gluteos'], 'NONE', 'squat'), e('puente', 'Puente de glúteo', ['gluteos'], 'NONE'), e('hip', 'Hip thrust', ['gluteos'], 'GYM')];
    expect(ids(exercise.rankForMuscle(legs, 'gluteos', new Set(), new Set()))).toEqual(['puente', 'sent', 'hip']);
    expect(exercise.rankForMuscle(catalog, 'gemelos', new Set(), new Set())).toEqual([]);
  });

  it('lo que ya haces va delante, y después lo del material que usas', () => {
    expect(ids(exercise.rankForMuscle(catalog, 'pecho', new Set(['mancu']), new Set(['DUMBBELLS', 'GYM'])))).toEqual(['mancu', 'banca', 'flex', 'fondos']);
  });

  it('para fortalecer no se propone cardio si hay al menos tres ejercicios de fuerza, salvo el que ya haces', () => {
    const hiit = e('hiit', 'HIIT', ['gluteos'], 'NONE', 'highknees', 'CARDIO');
    expect(ids(exercise.strengthFirst([hiit, ...catalog]))).not.toContain('hiit');
    expect(ids(exercise.strengthFirst([hiit, catalog[0]!]))).toEqual(['hiit', 'banca']);
    expect(ids(exercise.strengthFirst([hiit, ...catalog], new Set(['hiit'])))).toContain('hiit'); // el cardio que ya haces se queda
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

describe('partes del músculo y estiramientos', () => {
  const press = { primaryMuscles: ['pecho'], secondaryMuscles: ['hombros'], minutes: null, sets: 4, parts: ['pecho.superior', 'hombros.anterior'] };
  const flex = { primaryMuscles: ['pecho', 'triceps'], secondaryMuscles: [], minutes: null, sets: 6, parts: ['pecho.medio'] };
  const burpee = { primaryMuscles: ['pecho'], secondaryMuscles: [], minutes: null, sets: 3, parts: [] };
  const stretch = { primaryMuscles: ['pecho'], secondaryMuscles: [], minutes: null, sets: 2, parts: ['pecho.superior'], stretch: true };

  it('cada serie cuenta en la parte que nombra el ejercicio: 1 de principal, 0,5 de apoyo; sin parte no suma a ninguna', () => {
    const pecho = exercise.partLoads([press, flex, burpee], 'pecho');
    expect(pecho.map((p) => [p.part, p.sets, p.level])).toEqual([['pecho.superior', 4, 1], ['pecho.medio', 6, 2], ['pecho.inferior', 0, 0]]);
    expect(pecho[0]!.label).toBe('Superior');
    // El músculo suma también lo que no nombra parte (13), más que sus partes (10).
    expect(exercise.muscleLoads([press, flex, burpee], 'week').find((m) => m.muscle === 'pecho')!.sets).toBe(13);
    expect(exercise.partLoads([press], 'hombros').map((p) => p.sets)).toEqual([2, 0, 0]);
    expect(exercise.partLoads([press], 'biceps')).toEqual([]); // un músculo que no se divide
  });

  it('un estiramiento no suma series, ni a la parte, ni pinta el músculo, ni cuenta como trabajado', () => {
    expect(exercise.partLoads([stretch], 'pecho').every((p) => p.sets === 0)).toBe(true);
    expect(exercise.muscleLoads([stretch], 'day').every((m) => m.sets === 0 && m.level === 0)).toBe(true);
    expect(exercise.musclesWorked([stretch, { primaryMuscles: ['gemelos'], secondaryMuscles: [] }])).toEqual({ primaryMuscles: ['gemelos'], secondaryMuscles: [] });
    // Sus kcal sí cuentan: 2 × 30 s a 2,3 MET con 70 kg = 1,3 × 70 × 60/3600 = 1,5; + 1 descanso a MET 2 = 1,2.
    expect(exercise.entryKcal({ met: 2.3, secondsPerRep: 1 }, { sets: 2, reps: 30 }, 70)).toBe(2.7);
  });

  it('el catálogo base: partes de la lista cerrada y de un músculo del ejercicio; cada parte y cada músculo con partes tiene con qué trabajarse y estirarse', () => {
    for (const e of EXERCISES) {
      expect(exercise.cleanParts(e.parts), e.name).toEqual([...e.parts].sort((a, b) => MUSCLE_PART_IDS.indexOf(a as never) - MUSCLE_PART_IDS.indexOf(b as never)));
      for (const p of exercise.cleanParts(e.parts)) expect([...e.primary, ...e.secondary], `${e.name} → ${p}`).toContain(muscleOfPart(p));
      if (e.stretch) expect([e.kind, e.secondsPerRep, e.secondary.length], e.name).toEqual(['STRENGTH', 1, 0]);
    }
    for (const p of MUSCLE_PART_IDS) {
      const main = EXERCISES.filter((e) => !e.stretch && e.parts.includes(p) && e.primary.includes(muscleOfPart(p)));
      expect(main.length, p).toBeGreaterThanOrEqual(1);
    }
    for (const m of Object.keys(MUSCLE_PARTS)) expect(EXERCISES.filter((e) => e.stretch && e.primary.includes(m)).length, m).toBeGreaterThanOrEqual(2);
  });

  it('cada parte de un músculo tiene su estiramiento y cada músculo, su calentamiento; un calentamiento nunca suma carga', () => {
    for (const p of MUSCLE_PART_IDS) expect(EXERCISES.filter((e) => e.stretch && !e.warmup && e.parts.includes(p)).length, p).toBeGreaterThanOrEqual(1);
    for (const m of MUSCLES) expect(EXERCISES.filter((e) => e.warmup && e.primary.includes(m)).length, m).toBeGreaterThanOrEqual(1);
    for (const e of EXERCISES.filter((x) => x.warmup)) expect(e.stretch, e.name).toBe(true);
  });

  it('pecho, hombros, glúteos, abdominales y trapecio: cada parte tiene ejercicios en casa y fuera, y todos explican cómo se hacen (pasos o animación)', () => {
    for (const name of Object.keys(HOW_TO)) expect(EXERCISES.some((e) => e.name === name), name).toBe(true);
    for (const steps of Object.values(HOW_TO)) { expect(steps.length).toBe(3); for (const s of steps) expect(s.length).toBeLessThanOrEqual(140); }
    for (const m of ['pecho', 'hombros', 'gluteos', 'abdominales', 'trapecio'] as const) {
      for (const p of MUSCLE_PARTS[m]) {
        // «suyos»: los que nombran esa parte la primera de ese músculo (es donde más trabajan).
        const own = EXERCISES.filter((e) => !e.stretch && e.primary.includes(m) && e.parts.find((x) => muscleOfPart(x as never) === m) === p);
        expect(own.length, p).toBeGreaterThanOrEqual(3);
        expect(own.some((e) => e.equipment === 'NONE'), `${p} en casa`).toBe(true);
        expect(own.some((e) => e.equipment !== 'NONE'), `${p} con material`).toBe(true);
      }
      // (los antebrazos, sin partes, se comprueban aparte, debajo)
      for (const e of EXERCISES.filter((x) => !x.stretch && x.kind === 'STRENGTH' && x.primary.includes(m) && x.parts.some((p) => muscleOfPart(p as never) === m))) {
        expect(Boolean(e.howTo?.length) || animationFor(e.name) !== null, e.name).toBe(true);
      }
    }
  });

  it('ningún músculo ni parte se queda sin ejercicios propios: tres o más de fuerza, en casa y con material, y todos explican cómo se hacen', () => {
    const strength = EXERCISES.filter((e) => !e.stretch && e.kind === 'STRENGTH');
    for (const m of MUSCLES) {
      const own = strength.filter((e) => e.primary.includes(m));
      expect(own.length, m).toBeGreaterThanOrEqual(3);
      expect(own.some((e) => e.equipment === 'NONE'), `${m} en casa`).toBe(true);
      expect(own.some((e) => e.equipment !== 'NONE'), `${m} con material`).toBe(true);
    }
    for (const p of MUSCLE_PART_IDS) {
      const own = strength.filter((e) => e.primary.includes(muscleOfPart(p)) && e.parts.includes(p));
      expect(own.length, p).toBeGreaterThanOrEqual(3);
      expect(own.some((e) => e.equipment === 'NONE'), `${p} en casa`).toBe(true);
      expect(own.some((e) => e.equipment !== 'NONE'), `${p} con material`).toBe(true);
    }
    for (const e of strength) expect(Boolean(e.howTo?.length) || animationFor(e.name) !== null, e.name).toBe(true);
  });

  it('ningún ejercicio se queda a medias: todos explican cómo se hacen y dicen qué parte trabajan de sus músculos principales', () => {
    for (const e of EXERCISES) expect(Boolean(e.howTo?.length) || animationFor(e.name) !== null, e.name).toBe(true);
    for (const e of EXERCISES.filter((x) => !x.warmup)) {
      for (const m of e.primary.filter((x) => x in MUSCLE_PARTS)) expect(e.parts.some((p) => muscleOfPart(p as never) === m), `${e.name}: ${m}`).toBe(true);
    }
    for (const name of Object.keys(SUPPORT_PARTS)) expect(EXERCISES.some((e) => e.name === name), name).toBe(true);
    for (const e of EXERCISES) for (const p of e.parts) expect([...e.primary, ...e.secondary], `${e.name}: ${p}`).toContain(muscleOfPart(p as never));
  });

  it('antebrazos: ejercicios en casa y con material, todos con sus pasos, y estiramiento para las dos caras', () => {
    const own = EXERCISES.filter((e) => !e.stretch && e.primary[0] === 'antebrazos');
    expect(own.filter((e) => e.equipment === 'NONE').length).toBeGreaterThanOrEqual(4);
    expect(own.filter((e) => e.equipment !== 'NONE').length).toBeGreaterThanOrEqual(4);
    for (const e of own) expect(Boolean(e.howTo?.length) || animationFor(e.name) !== null, e.name).toBe(true);
    expect(EXERCISES.filter((e) => e.stretch && !e.warmup && e.primary[0] === 'antebrazos').length).toBeGreaterThanOrEqual(3);
  });

  it('todos los músculos tienen con qué estirarse y cada estiramiento explica cómo se hace en dos a cuatro pasos', () => {
    for (const m of MUSCLES) expect(EXERCISES.filter((e) => e.stretch && !e.warmup && e.primary.includes(m)).length, m).toBeGreaterThanOrEqual(1);
    for (const m of ['lumbares', 'gluteos', 'isquios', 'cuadriceps', 'pecho']) expect(EXERCISES.filter((e) => e.stretch && e.primary[0] === m).length, m).toBeGreaterThanOrEqual(2);
    for (const e of EXERCISES.filter((x) => x.stretch)) {
      expect(e.howTo?.length ?? 0, e.name).toBeGreaterThanOrEqual(2);
      expect(e.howTo!.length, e.name).toBeLessThanOrEqual(4);
      for (const step of e.howTo!) expect(step.length, e.name).toBeLessThanOrEqual(130);
    }
  });
});

describe('el cuello no se señala como carencia', () => {
  it('con todos los demás trabajados, «lo menos trabajado» no es el cuello', () => {
    const all = MUSCLES.filter((m) => m !== 'cuello').map((m, i) => ({ kind: 'STRENGTH' as const, primaryMuscles: [m], secondaryMuscles: [], minutes: null, sets: 3 + i, kcal: 10 }));
    const w = exercise.weeklySummary(all, 1, '2026-11-22', '2026-11-28');
    expect(w.muscles.find((m) => m.muscle === 'cuello')!.sets).toBe(0);
    expect(w.leastWorked).toBe('pecho');
  });
});

describe('los primeros cubren todas las partes; estirar no es cardio; las partes no suman el músculo', () => {
  it('de cada parte pasa delante su mejor ejercicio, empezando por la menos trabajada y sin cambiar el orden entre ellos', () => {
    const r = [{ id: 'press', parts: ['h.del'] }, { id: 'frontal', parts: ['h.del'] }, { id: 'lateral', parts: ['h.lado'] }, { id: 'boxeo', parts: [] }, { id: 'pajaros', parts: ['h.det'] }];
    expect(exercise.coverParts(r, ['h.det', 'h.lado', 'h.del']).map((x) => x.id)).toEqual(['press', 'lateral', 'pajaros', 'frontal', 'boxeo']);
    expect(exercise.coverParts(r, []).map((x) => x.id)).toEqual(['press', 'frontal', 'lateral', 'boxeo', 'pajaros']);
    // Uno que nombra dos partes cubre las dos.
    expect(exercise.coverParts([{ id: 'a', parts: ['x'] }, { id: 'ab', parts: ['x', 'y'] }], ['y', 'x']).map((x) => x.id)).toEqual(['ab', 'a']);
  });

  it('un estiramiento apuntado en minutos no suma minutos de cardio', () => {
    const w = exercise.weeklySummary([{ kind: 'CARDIO', primaryMuscles: ['isquios'], secondaryMuscles: [], minutes: 15, sets: null, kcal: 30, stretch: true }], 0, 'a', 'b');
    expect(w).toMatchObject({ cardioMinutes: 0, kcal: 30 });
  });

  it('un ejercicio con dos partes cuenta entero para cada una: las partes pueden sumar más que el músculo', () => {
    const e = [{ kind: 'STRENGTH' as const, primaryMuscles: ['gluteos' as const], secondaryMuscles: [], minutes: null, sets: 4, kcal: 10, parts: ['gluteos.mayor', 'gluteos.medio'] }];
    expect(exercise.partLoads(e, 'gluteos').map((p) => p.sets)).toEqual([4, 4, 0]);
  });
});

describe('cuánto trabaja cada músculo en un ejercicio', () => {
  it('el orden guardado es la importancia: en unas flexiones, pecho y tríceps mucho, hombros bastante y abdominales algo', () => {
    const f = exercise.exerciseFocus(['pecho', 'triceps'], ['hombros', 'abdominales'], ['pecho.medio', 'hombros.anterior']);
    expect(f.map((x) => [x.muscle, x.share, x.level])).toEqual([['pecho', 100, 3], ['triceps', 85, 3], ['hombros', 50, 2], ['abdominales', 40, 1]]);
    // Repetidos, inventados y un apoyo que ya es principal no cuentan dos veces.
    expect(exercise.exerciseFocus(['pecho', 'pecho', 'espalda'], ['pecho', 'biceps'], []).map((x) => x.muscle)).toEqual(['pecho', 'biceps']);
    expect(exercise.exerciseFocus([], [], [])).toEqual([]);
  });

  it('las partes de un músculo suman 100: lo nombrado se lleva la mayor parte y el resto se reparte', () => {
    const shares = (m: 'pecho' | 'hombros' | 'gluteos' | 'biceps', parts: string[]) => exercise.partSplit(m, parts).map((p) => [p.part, p.share]);
    expect(shares('pecho', [])).toEqual([['pecho.medio', 50], ['pecho.superior', 25], ['pecho.inferior', 25]]);
    expect(shares('pecho', ['pecho.superior'])).toEqual([['pecho.superior', 65], ['pecho.medio', 23], ['pecho.inferior', 12]]);
    expect(shares('pecho', ['pecho.medio'])).toEqual([['pecho.medio', 65], ['pecho.superior', 18], ['pecho.inferior', 17]]); // 17,5 y 17,5: el punto que sobra, a una sola
    expect(shares('pecho', ['pecho.medio', 'pecho.medio', 'pecho.medio', 'pecho.medio'])).toEqual(shares('pecho', ['pecho.medio'])); // repetidas no rompen
    expect(shares('hombros', ['hombros.lateral', 'hombros.posterior'])).toEqual([['hombros.lateral', 50], ['hombros.posterior', 35], ['hombros.anterior', 15]]);
    expect(shares('gluteos', ['gluteos.medio', 'gluteos.mayor'])).toEqual([['gluteos.medio', 50], ['gluteos.mayor', 35], ['gluteos.menor', 15]]);
    expect(shares('biceps', [])).toEqual([]);
    for (const m of ['pecho', 'hombros', 'gluteos'] as const) for (const parts of [[], [MUSCLE_PARTS[m][0]], [...MUSCLE_PARTS[m]]]) {
      expect(exercise.partSplit(m, parts).reduce((s, p) => s + p.share, 0)).toBe(100);
    }
  });

  it('varios ejercicios juntos: de cada músculo, el nivel más alto', () => {
    const a = { focus: exercise.exerciseFocus(['pecho'], ['hombros'], []) };
    const b = { focus: exercise.exerciseFocus(['hombros'], ['triceps', 'trapecio', 'abdominales'], []) };
    expect(exercise.focusLevels([a, b])).toEqual({ pecho: 3, hombros: 3, triceps: 2, trapecio: 1, abdominales: 1 });
  });

  it('dentro de una parte: lo que ya haces delante y después lo que más esfuerzo le dedica', () => {
    const e = (id: string, primary: string[], secondary: string[], parts: string[]) => ({ id, parts, focus: exercise.exerciseFocus(primary, secondary, parts) });
    const list = [e('banca', ['pecho'], [], ['pecho.medio']), e('inclinado', ['pecho'], [], ['pecho.superior']), e('pica', ['hombros'], ['pecho'], ['pecho.superior']), e('mixto', ['pecho'], [], ['pecho.medio', 'pecho.superior'])];
    expect(exercise.orderForPart(list, 'pecho.superior', new Set())).toEqual(['inclinado', 'mixto', 'pica']); // el mixto (pecho principal) le dedica más que la pica (pecho de apoyo)
    expect(exercise.orderForPart(list, 'pecho.superior', new Set(['pica']))).toEqual(['pica', 'inclinado', 'mixto']);
  });
});

describe('el orden del catálogo es la importancia de cada músculo', () => {
  const focusOf = (name: string) => { const e = EXERCISES.find((x) => x.name === name)!; return exercise.exerciseFocus(e.primary, e.secondary, e.parts); };
  const top = (name: string) => focusOf(name)[0]!.muscle;

  it('casos ancla: el primero es el que más trabaja', () => {
    expect([top('Flexiones'), top('Fondos'), top('Dominadas'), top('Sentadillas'), top('Peso muerto con barra'), top('Correr suave'), top('Burpees'), top('Hip thrust')])
      .toEqual(['pecho', 'triceps', 'dorsales', 'cuadriceps', 'gluteos', 'gemelos', 'cuadriceps', 'gluteos']);
    const flex = Object.fromEntries(focusOf('Flexiones').map((f) => [f.muscle, f.level]));
    expect(flex).toEqual({ pecho: 3, triceps: 3, hombros: 2, abdominales: 1 }); // lo que pidió el usuario: no todos iguales
    expect(focusOf('Burpees').find((f) => f.muscle === 'pecho')!.level).toBe(2); // una flexión rápida no es «mucho» pecho
  });

  it('todos los ejercicios del catálogo tienen reparto, con el primero al 100 % y partes que suman 100', () => {
    for (const e of EXERCISES) {
      const f = exercise.exerciseFocus(e.primary, e.secondary, e.parts);
      expect(f.length, e.name).toBe(new Set([...e.primary, ...e.secondary]).size);
      if (f.length) expect(f[0]!.share, e.name).toBe(100);
      for (const m of f) if (m.parts.length) expect(m.parts.reduce((s, p) => s + p.share, 0), e.name).toBe(100);
    }
  });

  it('sin músculos principales, el que más trabaja llena la barra pero sigue siendo suave; un estiramiento se pinta suave; el orden estimado se conserva', () => {
    expect(exercise.exerciseFocus([], ['abdominales', 'lumbares'], []).map((f) => [f.share, f.level])).toEqual([[100, 2], [80, 1]]);
    expect(exercise.focusLevels([{ stretch: true, focus: exercise.exerciseFocus(['pecho'], [], []) }])).toEqual({ pecho: 1 });
    expect(exercise.orderedMuscles(['triceps', 'pecho', 'triceps', 'espalda'])).toEqual(['triceps', 'pecho']);
  });
});

describe('reparto por partes: aislamiento y partes grandes', () => {
  const split = (name: string, muscle: string) => { const e = EXERCISES.find((x) => x.name === name)!; return exercise.exerciseFocus(e.primary, e.secondary, e.parts).find((f) => f.muscle === muscle)!.parts.map((p) => [p.part, p.share]); };

  it('nombrar el centro del glúteo nunca le da menos que no nombrar nada', () => {
    expect(split('Hip thrust', 'gluteos')[0]).toEqual(['gluteos.mayor', 82]);
    expect(exercise.partSplit('gluteos', [])[0]).toEqual({ part: 'gluteos.mayor', label: 'Mayor', share: 70 });
  });

  it('un aislamiento concentra más (80 %) que un compuesto (65 %)', () => {
    expect(exercise.partSplit('hombros', ['hombros.lateral'], true)[0]!.share).toBe(80);
    expect(exercise.partSplit('hombros', ['hombros.lateral'])[0]!.share).toBe(65);
    expect(split('Press inclinado con mancuernas', 'pecho')[0]).toEqual(['pecho.superior', 65]); // con dos apoyos, no es aislamiento
  });
});
