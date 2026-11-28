// Anotar el peso recalcula las sesiones de ejercicio de ese día guardadas con el peso supuesto (PostgreSQL real).
// Crea su usuario y su ejercicio y los borra.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nutrition/database';
import { onChange, time, users, workouts } from '../src/index';

const NAME = 'Ejercicio de prueba recalculo peso';
const cardio = { name: NAME, estimate: { kind: 'CARDIO' as const, met: 7.8, primaryMuscles: ['cuadriceps' as const], secondaryMuscles: [] } };

let userId: string;
let today: string;

beforeAll(async () => {
  userId = (await prisma.user.create({ data: { name: 'test-recalculo-peso' } })).id;
  today = time.today('Europe/Madrid');
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.exerciseCatalog.deleteMany({ where: { normalizedName: { startsWith: 'ejercicio de prueba recalculo' } } });
  await prisma.$disconnect();
});

describe('anotar el peso recalcula las sesiones con peso supuesto', () => {
  it('las del mismo día pasan al peso real y avisan del cambio; las de otros días no se tocan', async () => {
    const todayW = await workouts.logWorkout(userId, { entries: [{ ...cardio, minutes: 60 }] });
    const oldW = await workouts.logWorkout(userId, { entries: [{ ...cardio, minutes: 60 }] }, { localDate: time.addDays(today, -2) });
    const deleted = await workouts.logWorkout(userId, { entries: [{ ...cardio, minutes: 30 }] });
    await workouts.deleteWorkout(userId, deleted.id);
    expect(todayW).toMatchObject({ bodyWeightKg: 70, weightAssumed: true, kcal: 476 }); // 6,8 × 70 × 1 h

    const changes: string[] = [];
    const off = onChange((kind) => changes.push(kind));
    await users.logWeight(userId, 80);
    off();

    const after = await workouts.getWorkout(userId, todayW.id);
    expect(after).toMatchObject({ bodyWeightKg: 80, weightAssumed: false, kcal: 544 }); // 6,8 × 80
    expect(after.entries[0]!.kcal).toBe(544);
    expect(changes).toEqual(expect.arrayContaining(['weights', 'exercise']));
    expect(await workouts.getWorkout(userId, oldW.id)).toMatchObject({ bodyWeightKg: 70, weightAssumed: true, kcal: 476 });
    expect((await workouts.dayExercise(userId, today)).weightAssumed).toBe(false);
    // La sesión borrada no se recalcula (si se recupera, conserva lo que tenía).
    expect(await prisma.workout.findUniqueOrThrow({ where: { id: deleted.id } })).toMatchObject({ weightAssumed: true, bodyWeightKg: 70 });
  });

  it('corregir el peso el mismo día no vuelve a tocar sesiones ya calculadas con peso real', async () => {
    const before = await workouts.listWorkouts(userId, today);
    expect(await users.recalcAssumedWorkouts(userId, today, 90)).toBe(0);
    await users.logWeight(userId, 90);
    expect(await workouts.listWorkouts(userId, today)).toEqual(before);
  });
});
