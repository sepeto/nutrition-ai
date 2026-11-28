// Carreras y topes del ejercicio contra el PostgreSQL real: las llamadas se lanzan DE VERDAD a la vez (Promise.all) para
// comprobar que registrar, confirmar la rutina, repetir una comida, corregir y quitar entradas no fallan, no duplican y
// no dejan sesiones vacías. También: vista previa con el peso de la sesión, topes de duración, recuperar una rutina
// borrada y la fecha que acepta `log_workout`. Crea sus usuarios, ejercicios y alimentos y los borra.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { prisma } from '@nutrition/database';
import { DateSchema } from '@nutrition/shared';
import { ConflictError, exercise, meals, NotFoundError, routines, time, usual, workouts } from '../src/index';

// Nombres únicos por ejecución: otra pasada de la suite a la vez (otra terminal, otro agente) no pisa estos datos.
const RUN = Date.now().toString(36);
const PREFIX = `Carrera de prueba ${RUN}`;
const NORMALIZED = `carrera de prueba ${RUN}`;
const N = 6; // llamadas simultáneas

let userId: string;
let otherId: string;
let today: string;
let strengthId: string; // MET 8, 3 s por repetición
let cardioId: string; // MET 5,5
let slowId: string; // 10 s por repetición: para el tope de duración

const together = <T>(n: number, fn: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));

// Varias llamadas a la vez contra la base de datos real: con la máquina cargada tardan bastante más que un test normal.
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 });

/** Borra SOLO lo de esta ejecución. */
async function clean() {
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherId].filter(Boolean) } } }); // en cascada: sesiones, rutina, comidas, pesos
  await prisma.exerciseCatalog.deleteMany({ where: { normalizedName: { startsWith: NORMALIZED } } });
  await prisma.foodCatalog.deleteMany({ where: { normalizedName: { startsWith: NORMALIZED } } });
}

beforeAll(async () => {
  userId = (await prisma.user.create({ data: { name: 'test-carreras' } })).id;
  otherId = (await prisma.user.create({ data: { name: 'test-carreras-otro' } })).id;
  today = time.today('Europe/Madrid');
  const base = { source: 'ESTIMATED' as const, primaryMuscles: ['pecho'], secondaryMuscles: [] };
  strengthId = (await prisma.exerciseCatalog.create({ data: { ...base, name: `${PREFIX} fuerza`, normalizedName: `${NORMALIZED} fuerza`, kind: 'STRENGTH', met: 8, secondsPerRep: 3 } })).id;
  cardioId = (await prisma.exerciseCatalog.create({ data: { ...base, name: `${PREFIX} cardio`, normalizedName: `${NORMALIZED} cardio`, kind: 'CARDIO', met: 5.5, secondsPerRep: 3 } })).id;
  slowId = (await prisma.exerciseCatalog.create({ data: { ...base, name: `${PREFIX} lento`, normalizedName: `${NORMALIZED} lento`, kind: 'STRENGTH', met: 4, secondsPerRep: 10 } })).id;
});
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe('idempotencia con llamadas simultáneas', () => {
  it('registrar la misma sesión a la vez: ninguna falla, todas devuelven la misma y solo una la crea', async () => {
    const input = { clientRequestId: `carrera:${userId}:sesion`, entries: [{ exerciseId: strengthId, sets: 3, reps: 15 }] };
    const results = await together(N, () => workouts.logWorkoutResult(userId, input));
    expect(new Set(results.map((r) => r.workout.id)).size).toBe(1);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await prisma.workout.count({ where: { userId } })).toBe(1);
    // Y lo mismo por la entrada de la web (`logManualWorkout`), que es la que daba 500.
    const manual = await together(N, () => workouts.logManualWorkout(userId, { clientRequestId: 'toque-carrera', entries: [{ exerciseId: cardioId, minutes: 10 }] }));
    expect(new Set(manual.map((w) => w.id)).size).toBe(1);
    expect(await prisma.workout.count({ where: { userId } })).toBe(2);
    // Un reintento posterior sigue devolviendo la misma, sin crear.
    expect(await workouts.logWorkoutResult(userId, input)).toMatchObject({ created: false, workout: { id: results[0]!.workout.id } });
    await prisma.workout.deleteMany({ where: { userId } });
  });

  it('confirmar la rutina de hoy a la vez: una sola sesión y un solo `created`', async () => {
    await routines.setRoutine(userId, { name: 'Carreras', items: [{ weekday: exercise.weekdayOf(today), exerciseId: strengthId, sets: 3, reps: 15 }, { weekday: exercise.weekdayOf(today), exerciseId: cardioId, minutes: 20 }] });
    const results = await together(N, () => routines.confirmRoutineToday(userId));
    expect(new Set(results.map((r) => r.workout.id)).size).toBe(1);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(results[0]!.workout.entries).toHaveLength(2);
    expect(await prisma.workout.count({ where: { userId, source: 'ROUTINE' } })).toBe(1);
  });

  it('una rutina confirmada y borrada no se recupera si ya hay otra confirmada ese día (409); sin la otra, sí', async () => {
    const first = (await routines.confirmRoutineToday(userId)).workout;
    await workouts.deleteWorkout(userId, first.id);
    const second = await routines.confirmRoutineToday(userId);
    expect(second.created).toBe(true);
    expect(second.workout.id).not.toBe(first.id);
    const conflict = await workouts.restoreWorkout(userId, first.id).catch((e: unknown) => e);
    expect(conflict).toBeInstanceOf(ConflictError);
    expect(conflict).toMatchObject({ statusCode: 409, message: expect.stringContaining('ya hay otra rutina confirmada') });
    expect(await prisma.workout.count({ where: { userId, source: 'ROUTINE', deletedAt: null } })).toBe(1);
    // Una sesión manual borrada sí se recupera aunque haya rutina ese día.
    const manual = await workouts.logManualWorkout(userId, { entries: [{ exerciseId: cardioId, minutes: 5 }] });
    await workouts.deleteWorkout(userId, manual.id);
    expect((await workouts.restoreWorkout(userId, manual.id)).id).toBe(manual.id);
    // Borrada la otra rutina, la primera vuelve.
    await workouts.deleteWorkout(userId, second.workout.id);
    expect((await workouts.restoreWorkout(userId, first.id)).id).toBe(first.id);
    await routines.deleteRoutine(userId);
    await prisma.workout.deleteMany({ where: { userId } });
  });

  it('repetir la misma comida a la vez: una sola copia y un solo `created`', async () => {
    const original = await meals.logMeal(userId, { name: 'Bocadillo de carreras', items: [{ name: `${PREFIX} pan`, grams: 100, estimatedPer100: { kcal: 250, proteinG: 8, carbsG: 50, fatG: 2 } }] });
    const results = await together(N, () => usual.repeatMeal(userId, original.id, 'toque-carrera-1'));
    expect(new Set(results.map((r) => r.meal.id)).size).toBe(1);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(results[0]!.meal).toMatchObject({ source: 'REPEAT', totals: original.totals });
    expect(await prisma.meal.count({ where: { userId } })).toBe(2);
    expect(await usual.repeatMeal(userId, original.id, 'toque-carrera-1')).toMatchObject({ created: false, meal: { id: results[0]!.meal.id } });
    await expect(usual.repeatMeal(otherId, original.id, 'toque-carrera-1')).rejects.toThrow(NotFoundError);
  });
});

describe('escrituras simultáneas sobre una sesión', () => {
  const session = (entries: { exerciseId: string; sets?: number; reps?: number; minutes?: number }[]) => workouts.logManualWorkout(userId, { entries });

  it('quitar a la vez los dos ejercicios de una sesión no la deja viva y vacía', async () => {
    for (let round = 0; round < 3; round++) {
      const w = await session([{ exerciseId: strengthId, sets: 3, reps: 15 }, { exerciseId: cardioId, minutes: 10 }]);
      const results = await Promise.all(w.entries.map((e) => workouts.deleteWorkoutEntry(userId, e.id)));
      // Uno quita su ejercicio (queda 1) y el otro, que ya ve uno solo, borra la sesión con él dentro.
      expect(results.filter((r) => r.workout === null).length).toBeGreaterThanOrEqual(1);
      const row = await prisma.workout.findUniqueOrThrow({ where: { id: w.id }, include: { entries: true } });
      expect(row.deletedAt).not.toBeNull();
      expect(row.entries).toHaveLength(1);
      await expect(workouts.getWorkout(userId, w.id)).rejects.toThrow(NotFoundError);
      expect((await workouts.restoreWorkout(userId, w.id)).entries).toHaveLength(1); // y se puede deshacer
      await workouts.deleteWorkout(userId, w.id);
    }
    expect(await workouts.listWorkouts(userId, today)).toEqual([]);
  });

  it('quitar a la vez el mismo ejercicio: uno lo quita y los demás reciben «no encontrada»', async () => {
    const w = await session([{ exerciseId: strengthId, sets: 3, reps: 15 }, { exerciseId: cardioId, minutes: 10 }]);
    const results = await Promise.allSettled(Array.from({ length: 4 }, () => workouts.deleteWorkoutEntry(userId, w.entries[0]!.id)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of results) if (r.status === 'rejected') expect(r.reason).toBeInstanceOf(NotFoundError);
    expect((await workouts.getWorkout(userId, w.id)).entries).toHaveLength(1);
    await workouts.deleteWorkout(userId, w.id);
  });

  it('las lecturas no devuelven una sesión sin ejercicios (datos antiguos)', async () => {
    const w = await session([{ exerciseId: cardioId, minutes: 10 }]);
    await prisma.workoutEntry.deleteMany({ where: { workoutId: w.id } }); // como la dejaba la carrera antes del arreglo
    await expect(workouts.getWorkout(userId, w.id)).rejects.toThrow(NotFoundError);
    expect(await workouts.listWorkouts(userId, today)).toEqual([]);
    expect((await workouts.dayExercise(userId, today)).workouts).toEqual([]);
    expect((await workouts.recentIds(userId)).workoutIds).not.toContain(w.id);
    await expect(workouts.addWorkoutEntry(userId, w.id, { exerciseId: cardioId, minutes: 5 })).rejects.toThrow(NotFoundError);
    await prisma.workout.delete({ where: { id: w.id } });
  });

  it('corregir a la vez series y repeticiones de la misma entrada: se aplican las dos', async () => {
    for (let round = 0; round < 3; round++) {
      const w = await session([{ exerciseId: strengthId, sets: 3, reps: 15 }]);
      const id = w.entries[0]!.id;
      await Promise.all([workouts.updateWorkoutEntry(userId, id, { sets: 5 }), workouts.updateWorkoutEntry(userId, id, { reps: 20 }), workouts.updateWorkoutEntry(userId, id, { weightKg: 12 })]);
      const after = (await workouts.getWorkout(userId, w.id)).entries[0]!;
      expect(after).toMatchObject({ sets: 5, reps: 20, weightKg: 12 });
      expect(after.kcal).toBe(exercise.entryKcal({ met: 8, secondsPerRep: 3 }, { sets: 5, reps: 20 }, 70)); // las kcal son las de 5 × 20, no las de una mezcla
      await workouts.deleteWorkout(userId, w.id);
    }
  });

  it('añadir a la vez varios ejercicios: entran todos, cada uno en su posición', async () => {
    const w = await session([{ exerciseId: strengthId, sets: 1, reps: 5 }]);
    await together(N, () => workouts.addWorkoutEntry(userId, w.id, { exerciseId: cardioId, minutes: 5 }));
    const positions = (await prisma.workoutEntry.findMany({ where: { workoutId: w.id }, select: { position: true } })).map((e) => e.position).sort((a, b) => a - b);
    expect(positions).toEqual(Array.from({ length: N + 1 }, (_, i) => i));
    await workouts.deleteWorkout(userId, w.id);
  });
});

describe('vista previa al añadir a una sesión', () => {
  it('con `workoutId` usa el peso de esa sesión, que es con el que se guarda; sin él, el actual', async () => {
    await prisma.weightLog.create({ data: { userId, localDate: time.addDays(today, -2), weightKg: 70 } });
    const w = await workouts.logManualWorkout(userId, { entries: [{ exerciseId: strengthId, sets: 3, reps: 15 }] });
    expect(w).toMatchObject({ bodyWeightKg: 70, weightAssumed: false });
    await prisma.weightLog.create({ data: { userId, localDate: time.addDays(today, -1), weightKg: 100 } }); // el peso cambia después de registrar la sesión

    const entry = { exerciseId: cardioId, minutes: 60 };
    const now = await workouts.previewWorkout(userId, { entries: [entry] });
    expect(now).toMatchObject({ kcal: 450, bodyWeightKg: 100, weightAssumed: false }); // 4,5 × 100
    const inSession = await workouts.previewWorkout(userId, { entries: [entry], workoutId: w.id });
    expect(inSession).toMatchObject({ kcal: 315, bodyWeightKg: 70, weightAssumed: false }); // 4,5 × 70
    const saved = await workouts.addWorkoutEntry(userId, w.id, entry);
    expect(saved.entries.at(-1)!.kcal).toBe(inSession.kcal); // lo previsto es lo guardado

    await expect(workouts.previewWorkout(otherId, { entries: [entry], workoutId: w.id })).rejects.toThrow(NotFoundError); // sesión ajena
    await expect(workouts.previewWorkout(userId, { entries: [entry], workoutId: 'no-existe' })).rejects.toThrow(NotFoundError);
    await workouts.deleteWorkout(userId, w.id);
    await expect(workouts.previewWorkout(userId, { entries: [entry], workoutId: w.id })).rejects.toThrow(NotFoundError); // borrada
    await prisma.weightLog.deleteMany({ where: { userId } });
  });
});

describe('topes de cantidad', () => {
  it('el esquema rechaza cantidades absurdas con un mensaje claro', async () => {
    const tooMany = await workouts.logManualWorkout(userId, { entries: [{ exerciseId: strengthId, sets: 100, reps: 1000 }] }).catch((e: unknown) => e);
    expect(String((tooMany as Error).message)).toMatch(/Como mucho 30 series/);
    expect(String((tooMany as Error).message)).toMatch(/Como mucho 300 repeticiones/);
    await expect(workouts.logManualWorkout(userId, { entries: [{ exerciseId: cardioId, minutes: 481 }] })).rejects.toThrow(/480 minutos/);
    await expect(workouts.previewWorkout(userId, { entries: [{ exerciseId: strengthId, sets: 31, reps: 10 }] })).rejects.toThrow(/30 series/);
    expect(await prisma.workout.count({ where: { userId, deletedAt: null } })).toBe(0);
  });

  it('duración equivalente: como mucho 8 h por ejercicio (según sus segundos por repetición)', async () => {
    // 30 × 300 a 3 s + 29 descansos = 7,98 h: entra. A 10 s por repetición son 25,5 h: no.
    expect(exercise.entrySeconds({ secondsPerRep: 3 }, { sets: 30, reps: 300 })).toBe(28740);
    expect(exercise.entrySeconds({ secondsPerRep: 3 }, { minutes: 90 })).toBe(5400);
    const slow = { exerciseId: slowId, sets: 30, reps: 300 };
    await expect(workouts.logManualWorkout(userId, { entries: [slow] })).rejects.toThrow(RangeError);
    await expect(workouts.logManualWorkout(userId, { entries: [slow] })).rejects.toThrow(new RegExp(`«${PREFIX} lento»: 30 series × 300 repeticiones equivalen a 25,5 h seguidas; como mucho 8 h por ejercicio`));
    await expect(workouts.previewWorkout(userId, { entries: [slow] })).rejects.toThrow(/como mucho 8 h/);
    await expect(routines.setRoutine(userId, { name: 'Imposible', items: [{ weekday: 1, ...slow }] })).rejects.toThrow(/como mucho 8 h/);
    expect(await routines.getRoutine(userId)).toBeNull();

    const w = await workouts.logManualWorkout(userId, { entries: [{ exerciseId: slowId, sets: 3, reps: 10 }] });
    await expect(workouts.updateWorkoutEntry(userId, w.entries[0]!.id, { sets: 30, reps: 300 })).rejects.toThrow(/como mucho 8 h/);
    await expect(workouts.addWorkoutEntry(userId, w.id, slow)).rejects.toThrow(/como mucho 8 h/);
    expect((await workouts.getWorkout(userId, w.id)).entries).toHaveLength(1);
    expect((await workouts.getWorkout(userId, w.id)).entries[0]).toMatchObject({ sets: 3, reps: 10 });
    await workouts.deleteWorkout(userId, w.id);
  });

  it('duración equivalente: como mucho 12 h por sesión, también al añadir o alargar', async () => {
    const long = { exerciseId: cardioId, minutes: 400 };
    await expect(workouts.logManualWorkout(userId, { entries: [long, long] })).rejects.toThrow(/La sesión sumaría 13,3 h de ejercicio; como mucho 12 h por sesión/);
    const w = await workouts.logManualWorkout(userId, { entries: [long, { exerciseId: cardioId, minutes: 300 }] }); // 11,7 h: entra
    await expect(workouts.addWorkoutEntry(userId, w.id, { exerciseId: cardioId, minutes: 30 })).rejects.toThrow(/12 h por sesión/);
    await expect(workouts.previewWorkout(userId, { entries: [{ exerciseId: cardioId, minutes: 30 }], workoutId: w.id })).rejects.toThrow(/12 h por sesión/);
    await expect(workouts.updateWorkoutEntry(userId, w.entries[1]!.id, { minutes: 330 })).rejects.toThrow(/12 h por sesión/);
    expect((await workouts.updateWorkoutEntry(userId, w.entries[1]!.id, { minutes: 200 })).entries[1]).toMatchObject({ minutes: 200 }); // acortar siempre se puede
    await workouts.deleteWorkout(userId, w.id);
  });
});

describe('fechas', () => {
  it('`DateSchema` exige que la fecha exista, con mensaje en español', () => {
    expect(DateSchema.safeParse('2026-02-28').success).toBe(true);
    expect(DateSchema.safeParse('2028-02-29').success).toBe(true); // bisiesto
    for (const bad of ['2026-13-45', '2026-02-31', '2026-02-29', '2026-00-10', '2026-04-31']) {
      const r = DateSchema.safeParse(bad);
      expect(r.success, bad).toBe(false);
      expect(r.error!.issues.map((i) => i.message), bad).toEqual(['Esa fecha no existe en el calendario']);
    }
    expect(DateSchema.safeParse('ayer').error!.issues.map((i) => i.message)).toEqual(['Fecha en formato AAAA-MM-DD']);
  });

  it('una sesión manual con una fecha imposible no se guarda', async () => {
    await expect(workouts.logManualWorkout(userId, { date: '2026-02-31', entries: [{ exerciseId: cardioId, minutes: 10 }] })).rejects.toThrow(/no existe en el calendario/);
  });

  it('`assertPerformedAt` (log_workout del agente): nunca futuro y como mucho 6 días atrás', () => {
    const now = new Date('2026-11-28T18:00:00+01:00');
    const check = (at?: string) => workouts.assertPerformedAt(at, 'Europe/Madrid', now);
    expect(() => check()).not.toThrow();
    expect(() => check('2026-11-28T09:30:00+01:00')).not.toThrow();
    expect(() => check('2026-11-28T18:05:00+01:00')).not.toThrow(); // unos minutos de margen de reloj
    expect(() => check('2026-11-22T08:00:00+01:00')).not.toThrow(); // hace 6 días
    expect(() => check('2026-11-21T20:00:00+01:00')).toThrow(/demasiado antiguo: solo se puede registrar ejercicio de los últimos 6 días \(del 2026-11-22 a hoy, 2026-11-28\)/);
    expect(() => check('2026-11-29T10:00:00+01:00')).toThrow(/está en el futuro/);
    expect(() => check('2027-11-28T10:00:00+01:00')).toThrow(RangeError);
    expect(() => check('mañana por la tarde')).toThrow(/no es una fecha ISO 8601 válida/);
  });
});
