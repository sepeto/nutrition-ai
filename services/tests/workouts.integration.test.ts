// Ejercicio contra el PostgreSQL real: alta estimada, registrar (idempotente, peso supuesto), corregir, borrar, día con
// objetivo ajustado y balance, reparto semanal, y rutina + confirmar hoy. Crea sus usuarios y ejercicios y los borra.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nutrition/database';
import * as trainingSvc from '../src/training';
import { exercise, NotFoundError, profile, routines, summaries, time, users, workouts } from '../src/index';

const PREFIX = 'Ejercicio de prueba';
const cardio = { name: `${PREFIX} cardio`, estimate: { kind: 'CARDIO' as const, met: 7.8, primaryMuscles: ['hombros' as const], secondaryMuscles: ['abdominales' as const] } };
const strength = { name: `${PREFIX} fuerza`, estimate: { kind: 'STRENGTH' as const, met: 8, primaryMuscles: ['pecho' as const, 'triceps' as const], secondaryMuscles: ['hombros' as const] } };

let userId: string;
let otherId: string;
let today: string;

beforeAll(async () => {
  userId = (await prisma.user.create({ data: { name: 'test-ejercicio' } })).id;
  otherId = (await prisma.user.create({ data: { name: 'test-ejercicio-otro' } })).id;
  today = time.today('Europe/Madrid');
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherId] } } }); // en cascada: sesiones, rutina, pesos
  await prisma.exerciseCatalog.deleteMany({ where: { normalizedName: { startsWith: 'ejercicio de prueba' } } });
  await prisma.$disconnect();
});

describe('catálogo de ejercicios', () => {
  it('el alta estimada acota el MET, limpia músculos y reutiliza el nombre si ya existe', async () => {
    const created = await prisma.$transaction((tx) => workouts.getOrCreateEstimatedExercise(tx, `  ${PREFIX} Extremo `, { kind: 'CARDIO', met: 25, primaryMuscles: ['gemelos'], secondaryMuscles: ['gemelos', 'gluteos'] }));
    expect(created).toMatchObject({ name: `${PREFIX} Extremo`, source: 'ESTIMATED', met: 16, secondsPerRep: 3, primaryMuscles: ['gemelos'], secondaryMuscles: ['gluteos'] });
    const again = await prisma.$transaction((tx) => workouts.getOrCreateEstimatedExercise(tx, `${PREFIX} extremo`, { kind: 'STRENGTH', met: 3, primaryMuscles: ['pecho'] }));
    expect(again).toMatchObject({ id: created.id, met: 16, kind: 'CARDIO' });
    await expect(prisma.$transaction((tx) => workouts.getOrCreateEstimatedExercise(tx, `${PREFIX} raro`, { kind: 'CARDIO', met: 5, primaryMuscles: ['espalda' as never] }))).rejects.toThrow();
  });

  it('busca por palabras, sin acentos', async () => {
    const found = await workouts.searchExercises('prueba extremo');
    expect(found[0]).toMatchObject({ name: `${PREFIX} Extremo`, kind: 'CARDIO' });
    expect(await workouts.searchExercises('de la')).toEqual([]);
  });
});

describe('sesiones', () => {
  let workoutId: string;
  let strengthEntryId: string;

  it('sin peso anotado calcula con 70 kg y lo marca; registrar es idempotente', async () => {
    const input = { clientRequestId: `test-ejercicio:${userId}:1`, entries: [{ ...cardio, minutes: 60 }, { ...strength, sets: 3, reps: 15, weightKg: 10 }] };
    const w = await workouts.logWorkout(userId, input);
    workoutId = w.id;
    strengthEntryId = w.entries[1]!.id;
    expect(w).toMatchObject({ source: 'TEXT', localDate: today, bodyWeightKg: 70, weightAssumed: true, kcal: 496.7 });
    expect(w.entries.map((e) => [e.exercise.name, e.kcal])).toEqual([[`${PREFIX} cardio`, 476], [`${PREFIX} fuerza`, 20.7]]); // 6,8 × 70 · 7 × 70 × 0,0375 + 70/30
    expect(w.entries[1]).toMatchObject({ sets: 3, reps: 15, minutes: null, weightKg: 10 });

    expect((await workouts.logWorkout(userId, input)).id).toBe(w.id);
    expect(await workouts.listWorkouts(userId, today)).toHaveLength(1);
  });

  it('valida la entrada: minutos o series × repeticiones, y un ejercicio que exista', async () => {
    await expect(workouts.logWorkout(userId, { entries: [{ ...cardio, minutes: 30, sets: 3, reps: 10 }] })).rejects.toThrow();
    await expect(workouts.logWorkout(userId, { entries: [{ ...strength, sets: 3 }] })).rejects.toThrow();
    await expect(workouts.logWorkout(userId, { entries: [{ name: 'sin estimación', minutes: 10 }] })).rejects.toThrow();
    await expect(workouts.logWorkout(userId, { entries: [{ exerciseId: 'no-existe', minutes: 10 }] })).rejects.toThrow(NotFoundError);
    expect(await workouts.listWorkouts(userId, today)).toHaveLength(1);
  });

  it('corregir recalcula con el peso de la sesión; no se corrige lo de otro usuario', async () => {
    // Anotado en otro día: vale para las sesiones siguientes, no para esta. (Anotarlo el MISMO día sí recalcula las
    // sesiones hechas con el peso supuesto: tests/weightRecalc.integration.test.ts.)
    await users.logWeight(userId, 80, time.addDays(today, -1));
    let w = await workouts.updateWorkoutEntry(userId, strengthEntryId, { sets: 4 });
    expect(w.entries[1]).toMatchObject({ sets: 4, reps: 15, kcal: 28 }); // 7 × 70 × 0,05 + 70 × (180/3600) = 24,5 + 3,5
    w = await workouts.updateWorkoutEntry(userId, strengthEntryId, { minutes: 10, weightKg: null });
    expect(w.entries[1]).toMatchObject({ minutes: 10, sets: null, reps: null, weightKg: null, kcal: 81.7 }); // 7 × 70 / 6
    w = await workouts.updateWorkoutEntry(userId, strengthEntryId, { sets: 3, reps: 15 });
    expect(w.entries[1]).toMatchObject({ minutes: null, sets: 3, reps: 15, kcal: 20.7 });
    expect(w.bodyWeightKg).toBe(70);

    await expect(workouts.updateWorkoutEntry(userId, w.entries[0]!.id, { reps: 10 })).rejects.toThrow(RangeError); // era por minutos: faltan las series
    await expect(workouts.updateWorkoutEntry(userId, strengthEntryId, {})).rejects.toThrow();
    await expect(workouts.updateWorkoutEntry(otherId, strengthEntryId, { sets: 9 })).rejects.toThrow(NotFoundError);
    await expect(workouts.getWorkout(otherId, workoutId)).rejects.toThrow(NotFoundError);
  });

  it('el día: kcal y músculos de ejercicio, objetivo ajustado al 50 % y balance de energía', async () => {
    let day = await summaries.getDay(userId, today);
    expect(day.exercise).toMatchObject({ date: today, kcal: 496.7, weightAssumed: true, primaryMuscles: ['pecho', 'hombros', 'triceps'], secondaryMuscles: ['abdominales'] });
    expect(day.exercise.workouts.map((w) => w.id)).toEqual([workoutId]);
    expect(day.goal).toEqual({ kcal: 2200, proteinG: 150, carbsG: 230, fatG: 70 }); // el objetivo base no cambia
    expect(day.goalAdjusted).toEqual({ kcal: 2448, proteinG: 150, carbsG: 230, fatG: 70 }); // + mitad de 496,7
    expect(day.extraRefs.satFatMaxG).toBe(24); // las referencias siguen saliendo del objetivo base
    // Ficha incompleta: no se inventa el gasto.
    expect(day.energy).toEqual({ eatenKcal: 0, bmrKcal: null, dailyMovementKcal: null, exerciseKcal: 497, totalExpenditureKcal: null, balanceKcal: null, missing: ['altura', 'fecha de nacimiento', 'sexo', 'nivel de actividad'] });

    await profile.updateProfile(userId, { heightCm: 180, birthDate: '1990-01-01', sex: 'MALE', activityLevel: 'SEDENTARY' });
    day = await summaries.getDay(userId, today);
    const bmr = day.energy.bmrKcal!;
    expect(bmr).toBeGreaterThan(1500);
    expect(day.energy).toMatchObject({ dailyMovementKcal: Math.round(bmr * 0.2), totalExpenditureKcal: bmr + Math.round(bmr * 0.2) + 497, missing: [] });
    expect(day.energy.balanceKcal).toBe(-day.energy.totalExpenditureKcal!);

    const empty = await summaries.getDay(otherId, today);
    expect(empty.exercise).toMatchObject({ kcal: 0, workouts: [], primaryMuscles: [] });
    expect(empty.goalAdjusted).toEqual(empty.goal);
  });

  it('reparto semanal: series por músculo, cardio aparte y solo los últimos 7 días', async () => {
    const old = await workouts.logWorkout(userId, { performedAt: new Date(Date.now() - 9 * 86400_000).toISOString(), entries: [{ ...strength, sets: 10, reps: 10 }] });
    expect(old.bodyWeightKg).toBe(80); // ya hay peso anotado
    expect(old.weightAssumed).toBe(false);
    const week = await workouts.weekExercise(userId, today);
    const sets = Object.fromEntries(week.muscles.map((m) => [m.muscle, m.sets]));
    expect(week).toMatchObject({ from: time.addDays(today, -6), to: today, sessions: 1, cardioMinutes: 60, kcal: 496.7 });
    expect(sets).toMatchObject({ pecho: 3, triceps: 3, hombros: 1.5, abdominales: 0 });
    expect(week.leastWorked).toBe('biceps');
  });

  it('borrar es marcar: deja de contar y no se puede borrar dos veces ni lo de otro', async () => {
    await expect(workouts.deleteWorkout(otherId, workoutId)).rejects.toThrow(NotFoundError);
    await workouts.deleteWorkout(userId, workoutId);
    expect((await summaries.getDay(userId, today)).exercise.kcal).toBe(0);
    expect(await prisma.workout.findUnique({ where: { id: workoutId } })).toMatchObject({ clientRequestId: null, deletedAt: expect.any(Date) });
    await expect(workouts.deleteWorkout(userId, workoutId)).rejects.toThrow(NotFoundError);
  });
});

describe('apuntar a mano desde la web', () => {
  let exerciseId: string;
  let cardioId: string;

  beforeAll(async () => {
    exerciseId = (await prisma.exerciseCatalog.findUniqueOrThrow({ where: { normalizedName: 'ejercicio de prueba fuerza' } })).id;
    cardioId = (await prisma.exerciseCatalog.findUniqueOrThrow({ where: { normalizedName: 'ejercicio de prueba cardio' } })).id;
  });

  it('la vista previa calcula kcal, músculos y carga sin guardar nada', async () => {
    const before = await prisma.workout.count({ where: { userId } });
    const p = await workouts.previewWorkout(userId, { entries: [{ exerciseId, sets: 3, reps: 15, weightKg: 10 }, { exerciseId: cardioId, minutes: 60 }] });
    expect(p).toMatchObject({ kcal: 567.7, bodyWeightKg: 80, weightAssumed: false, primaryMuscles: ['pecho', 'hombros', 'triceps'], secondaryMuscles: ['abdominales'] }); // 23,7 + 6,8 × 80
    expect(p.entries.map((e) => [e.exercise.id, e.kcal, e.weightKg])).toEqual([[exerciseId, 23.7, 10], [cardioId, 544, null]]);
    expect(p.muscles.find((m) => m.muscle === 'pecho')).toMatchObject({ sets: 3, level: 2 });
    expect(p.muscles.find((m) => m.muscle === 'hombros')).toMatchObject({ sets: 1.5, cardioMinutes: 60, level: 3 });
    expect(p.levels).toMatchObject({ pecho: 2, hombros: 3, triceps: 2, gemelos: 0 });
    expect(await prisma.workout.count({ where: { userId } })).toBe(before);

    // Sin peso anotado: 70 kg y lo dice. Vacío: todo a cero. Un ejercicio que no existe: 404.
    expect(await workouts.previewWorkout(otherId, { entries: [{ exerciseId: cardioId, minutes: 60 }] })).toMatchObject({ kcal: 476, bodyWeightKg: 70, weightAssumed: true });
    expect(await workouts.previewWorkout(userId, { entries: [] })).toMatchObject({ kcal: 0, entries: [], primaryMuscles: [] });
    await expect(workouts.previewWorkout(userId, { entries: [{ exerciseId: 'no-existe', minutes: 5 }] })).rejects.toThrow(NotFoundError);
    await expect(workouts.previewWorkout(userId, { entries: [{ exerciseId, minutes: 5, sets: 2, reps: 2 }] })).rejects.toThrow();
  });

  it('sesión manual: idempotente, en un día pasado de la última semana y nunca en el futuro', async () => {
    const input = { clientRequestId: 'toque-1', entries: [{ exerciseId, sets: 3, reps: 15 }, { exerciseId: cardioId, minutes: 30 }] };
    const w = await workouts.logManualWorkout(userId, input);
    expect(w).toMatchObject({ source: 'MANUAL', localDate: today, kcal: 295.7, weightAssumed: false }); // 23,7 + 272
    expect((await workouts.logManualWorkout(userId, input)).id).toBe(w.id);
    // El mismo id de cliente en otro usuario no choca ni devuelve la sesión ajena.
    const foreign = await workouts.logManualWorkout(otherId, input);
    expect(foreign.id).not.toBe(w.id);

    const past = time.addDays(today, -3);
    const old = await workouts.logManualWorkout(userId, { date: past, entries: [{ exerciseId: cardioId, minutes: 10 }] });
    expect(old.localDate).toBe(past);
    expect((await workouts.dayExercise(userId, past)).workouts.map((x) => x.id)).toEqual([old.id]);
    await expect(workouts.logManualWorkout(userId, { date: time.addDays(today, 1), entries: [{ exerciseId, sets: 1, reps: 1 }] })).rejects.toThrow(RangeError);
    await expect(workouts.logManualWorkout(userId, { date: time.addDays(today, -7), entries: [{ exerciseId, sets: 1, reps: 1 }] })).rejects.toThrow(RangeError);
    await expect(workouts.logManualWorkout(userId, { entries: [] })).rejects.toThrow();
    await workouts.deleteWorkout(userId, old.id);
    await workouts.deleteWorkout(otherId, foreign.id);

    // Añadir un ejercicio, cambiar la carga, quitarlo y, al quitar el último, la sesión se borra y se puede recuperar.
    let s = await workouts.addWorkoutEntry(userId, w.id, { exerciseId, sets: 2, reps: 10, weightKg: 8 });
    expect(s.entries.map((e) => [e.exercise.id, e.sets, e.weightKg])).toEqual([[exerciseId, 3, null], [cardioId, null, null], [exerciseId, 2, 8]]);
    expect(s.kcal).toBe(306.4); // + 7 × 80 × (60/3600) + 80 × (60/3600) = 9,3 + 1,3 → 10,7
    await expect(workouts.addWorkoutEntry(otherId, w.id, { exerciseId, sets: 1, reps: 1 })).rejects.toThrow(NotFoundError);
    await expect(workouts.addWorkoutEntry(userId, w.id, { exerciseId: 'no-existe', minutes: 1 })).rejects.toThrow(NotFoundError);
    s = await workouts.updateWorkoutEntry(userId, s.entries[2]!.id, { weightKg: 12.5 });
    expect(s.entries[2]).toMatchObject({ sets: 2, reps: 10, weightKg: 12.5 });
    expect(s.kcal).toBe(306.4); // la carga no entra en las kcal

    await expect(workouts.deleteWorkoutEntry(otherId, s.entries[2]!.id)).rejects.toThrow(NotFoundError);
    let res = await workouts.deleteWorkoutEntry(userId, s.entries[2]!.id);
    expect(res.workout!.entries).toHaveLength(2);
    res = await workouts.deleteWorkoutEntry(userId, s.entries[1]!.id);
    expect(res.workout).toMatchObject({ kcal: 23.7 });
    res = await workouts.deleteWorkoutEntry(userId, s.entries[0]!.id);
    expect(res.workout).toBeNull();
    await expect(workouts.getWorkout(userId, w.id)).rejects.toThrow(NotFoundError);
    await expect(workouts.restoreWorkout(otherId, w.id)).rejects.toThrow(NotFoundError);
    const back = await workouts.restoreWorkout(userId, w.id);
    expect(back.entries).toHaveLength(1);
    await expect(workouts.restoreWorkout(userId, w.id)).rejects.toThrow(NotFoundError); // ya no está borrada

    // Recientes: sale de las sesiones vivas, con la última cantidad.
    const recent = await workouts.recentExercises(userId);
    expect(recent.find((r) => r.exercise.id === exerciseId)).toMatchObject({ lastDate: today, last: { sets: 3, reps: 15, minutes: null } });
    expect(await workouts.recentExercises(otherId)).toEqual([]);

    // Al tocar un músculo: lo que ya haces va primero y con su última cantidad; quien no ha hecho nada, sin fecha.
    const focus = await workouts.muscleFocus(userId, 'pecho', today);
    expect(focus).toMatchObject({ muscle: 'pecho', label: 'Pecho', lastDate: today, daysSince: 0 });
    expect(focus.suggestions[0]).toMatchObject({ exercise: { id: exerciseId }, reason: 'usual', last: { sets: 3, reps: 15 } });
    expect(focus.suggestions.every((s) => s.exercise.primaryMuscles.includes('pecho'))).toBe(true);
    expect((await workouts.muscleFocus(userId, 'pecho', time.addDays(today, 9))).daysSince).toBe(9);
    const blank = await workouts.muscleFocus(otherId, 'pecho', today);
    expect(blank).toMatchObject({ lastDate: null, daysSince: null });
    expect(blank.suggestions.length).toBe(focus.suggestions.length);
    expect(blank.suggestions.every((s) => s.reason === 'primary' && s.last === null)).toBe(true);
    await workouts.deleteWorkout(userId, w.id);
  });
});

describe('rutina', () => {
  it('se guarda entera, dice lo que toca hoy y confirmar registra una sola sesión', async () => {
    expect(await routines.getRoutine(userId)).toBeNull();
    expect(await routines.routineToday(userId)).toMatchObject({ date: today, routineName: null, items: [], workoutId: null });
    await expect(routines.confirmRoutineToday(userId)).rejects.toThrow(RangeError);

    const weekday = exercise.weekdayOf(today);
    const otherDay = (weekday % 7) + 1;
    await routines.setRoutine(userId, { name: 'Vieja', items: [{ weekday, ...cardio, minutes: 5 }] });
    const routine = await routines.setRoutine(userId, {
      name: ' Semana de prueba ',
      items: [{ weekday: otherDay, ...cardio, minutes: 20 }, { weekday, ...cardio, minutes: 30 }, { weekday, ...strength, sets: 3, reps: 15, weightKg: 12 }],
    });
    expect(routine.name).toBe('Semana de prueba');
    expect(routine.items).toHaveLength(3); // reemplaza: no queda nada de la vieja
    expect(await prisma.routine.count({ where: { userId } })).toBe(1);

    // Lo contado por chat cuenta como hecho: confirmar no lo duplica.
    const told = await workouts.logWorkout(userId, { entries: [{ ...cardio, minutes: 30 }] });
    const plan = await routines.routineToday(userId);
    expect(plan).toMatchObject({ weekday, routineName: 'Semana de prueba', workoutId: null });
    expect(plan.items.map((i) => [i.exercise.name, i.done, i.estimatedKcal])).toEqual([[`${PREFIX} cardio`, true, 272], [`${PREFIX} fuerza`, false, 23.7]]); // con 80 kg

    const first = await routines.confirmRoutineToday(userId);
    expect(first.created).toBe(true);
    expect(first.workout).toMatchObject({ source: 'ROUTINE', note: 'Semana de prueba', localDate: today, kcal: 23.7 });
    expect(first.workout.entries).toHaveLength(1);
    expect(first.workout.entries[0]).toMatchObject({ sets: 3, reps: 15, weightKg: 12 });

    const second = await routines.confirmRoutineToday(userId);
    expect(second).toMatchObject({ created: false, workout: { id: first.workout.id } });
    expect(await workouts.listWorkouts(userId, today)).toHaveLength(2);
    const after = await routines.routineToday(userId);
    expect(after.workoutId).toBe(first.workout.id);
    expect(after.items.every((i) => i.done)).toBe(true);

    // Borrada la sesión confirmada (y la contada), se puede volver a confirmar: ahora entra todo lo de hoy.
    await workouts.deleteWorkout(userId, first.workout.id);
    await workouts.deleteWorkout(userId, told.id);
    const third = await routines.confirmRoutineToday(userId);
    expect(third.created).toBe(true);
    expect(third.workout.entries).toHaveLength(2);
    await expect(routines.confirmRoutineToday(otherId)).rejects.toThrow(RangeError);
  });

  it('borrar la rutina vuelve al estado «sin rutina» y no toca la de otro', async () => {
    expect(await routines.deleteRoutine(otherId)).toEqual({ deleted: false });
    const saved = (await routines.getRoutine(userId))!;
    expect(await routines.deleteRoutine(userId)).toEqual({ deleted: true });
    expect(await routines.getRoutine(userId)).toBeNull();
    expect(await routines.routineToday(userId)).toMatchObject({ routineName: null, items: [] });
    expect(await prisma.routineItem.count({ where: { routineId: saved.id } })).toBe(0);
    // Deshacer = volver a guardarla con lo que había.
    await routines.setRoutine(userId, { name: saved.name, items: saved.items.map((i) => ({ weekday: i.weekday, exerciseId: i.exercise.id, minutes: i.minutes, sets: i.sets, reps: i.reps, weightKg: i.weightKg })) });
    expect((await routines.getRoutine(userId))!.items).toHaveLength(saved.items.length);
  });

  it('una rutina con un ejercicio que no existe no se guarda', async () => {
    await expect(routines.setRoutine(userId, { name: 'Rota', items: [{ weekday: 1, exerciseId: 'no-existe', minutes: 10 }] })).rejects.toThrow(NotFoundError);
    await expect(routines.setRoutine(userId, { name: 'Rota', items: [{ weekday: 8, ...cardio, minutes: 10 }] })).rejects.toThrow();
    expect((await routines.getRoutine(userId))!.name).toBe('Semana de prueba');
  });
});

describe('partes y estiramientos al tocar un músculo', () => {
  it('reparte las series de 7 días por parte, y un estiramiento va aparte: ni series, ni color, ni «última vez»', async () => {
    const who = (await prisma.user.create({ data: { name: 'test-ejercicio-partes' } })).id;
    const make = (name: string, extra: object) => prisma.exerciseCatalog.create({ data: { name: `${PREFIX} ${name}`, normalizedName: `ejercicio de prueba ${name}`, kind: 'STRENGTH', met: 5, primaryMuscles: ['pecho'], ...extra } });
    const upper = await make('pecho alto', { parts: ['pecho.superior'] });
    const stretch = await make('estirar pecho', { met: 2.3, secondsPerRep: 1, stretch: true });
    try {
      expect(workouts.toExerciseDTO(upper)).toMatchObject({ parts: ['pecho.superior'], stretch: false });
      // Solo estirar: hay kcal, pero el pecho sigue sin trabajar.
      await workouts.logWorkout(who, { source: 'MANUAL', entries: [{ exerciseId: stretch.id, sets: 2, reps: 30 }] });
      const onlyStretch = await workouts.dayExercise(who, today);
      expect(onlyStretch.kcal).toBeGreaterThan(0);
      expect(onlyStretch.primaryMuscles).toEqual([]);
      expect(onlyStretch.levels.pecho).toBe(0);
      expect(await workouts.muscleFocus(who, 'pecho', today)).toMatchObject({ lastDate: null, daysSince: null });

      await workouts.logWorkout(who, { source: 'MANUAL', entries: [{ exerciseId: upper.id, sets: 4, reps: 10 }] });
      const focus = await workouts.muscleFocus(who, 'pecho', today);
      expect(focus.daysSince).toBe(0);
      expect(focus.parts.map((p) => [p.part, p.sets])).toEqual([['pecho.superior', 4], ['pecho.medio', 0], ['pecho.inferior', 0]]);
      expect(focus.suggestions.some((s) => s.exercise.stretch)).toBe(false);
      expect(focus.suggestions[0]).toMatchObject({ exercise: { id: upper.id }, reason: 'usual' });
      expect(focus.stretches[0]).toMatchObject({ exercise: { id: stretch.id, stretch: true }, reason: 'usual', last: { sets: 2, reps: 30 } });
      expect((await workouts.weekExercise(who, today)).muscles.find((m) => m.muscle === 'pecho')!.sets).toBe(4);
      // Pasada la semana, las partes vuelven a cero; un músculo sin partes no trae ninguna.
      expect((await workouts.muscleFocus(who, 'pecho', time.addDays(today, 8))).parts.every((p) => p.sets === 0)).toBe(true);
      expect((await workouts.muscleFocus(who, 'biceps', today)).parts).toEqual([]);
    } finally {
      await prisma.user.delete({ where: { id: who } });
    }
  });
});

describe('estiramientos fuera del catálogo y sesiones solo de estirar', () => {
  it('un estiramiento estimado por el chat no es carga, ni día de fuerza, ni sesión de entrenamiento, ni progreso', async () => {
    const who = (await prisma.user.create({ data: { name: 'test-ejercicio-estirar' } })).id;
    try {
      const w = await workouts.logWorkout(who, { entries: [{ name: `${PREFIX} estirar isquios`, estimate: { kind: 'STRENGTH', met: 2.3, primaryMuscles: ['isquios'], stretch: true }, sets: 3, reps: 30 }] });
      expect(w.entries[0]!.exercise).toMatchObject({ stretch: true, secondsPerRep: 1 });
      const week = await workouts.weekExercise(who, today);
      expect(week).toMatchObject({ sessions: 0, leastWorked: null });
      expect(week.kcal).toBeGreaterThan(0);
      expect(week.muscles.every((m) => m.sets === 0)).toBe(true);
      expect(await profile.strengthDaysPerWeek(who)).toBe(0);
      const preview = await workouts.previewWorkout(who, { entries: [{ exerciseId: w.entries[0]!.exercise.id, sets: 2, reps: 30 }] });
      expect(preview.kcal).toBeGreaterThan(0);
      expect(preview.primaryMuscles).toEqual([]);
      expect(preview.levels.isquios).toBe(0);
      // Lo que ve el coach: ni día de fuerza, ni progreso, ni el cuello señalado como músculo sin trabajar.
      const t = await trainingSvc.getTrainingSummary(who, today);
      expect(t).toMatchObject({ sessions: 0, strengthDays: 0, progress: [] });
      expect(t.muscles.map((m) => m.muscle)).not.toContain('cuello');
      expect(t.muscles).toHaveLength(13);
    } finally {
      await prisma.user.delete({ where: { id: who } });
    }
  });
});
