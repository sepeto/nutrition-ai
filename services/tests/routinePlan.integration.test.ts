// Asistente de rutinas contra el PostgreSQL real: la propuesta sale del catálogo sembrado y se puede guardar tal cual
// como rutina; la vigencia (`weeks`) se conserva al editar, y una rutina caducada sigue guardada pero no propone nada.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nutrition/database';
import { exercise, routines, time } from '../src/index';

let userId: string;
let today: string;

beforeAll(async () => {
  userId = (await prisma.user.create({ data: { name: 'test-asistente-rutina' } })).id;
  today = time.today('Europe/Madrid');
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.$disconnect();
});

describe('asistente de rutinas', () => {
  it('propone una semana con el catálogo real, sin guardar nada, y la propuesta se puede crear tal cual', async () => {
    const weekday = exercise.weekdayOf(today);
    const plan = await routines.proposeRoutine(userId, { goal: 'fat', place: 'home', level: 'beginner', minutes: 40, weekdays: [weekday, (weekday % 7) + 1], focus: ['gluteos'] });
    expect(plan.days).toHaveLength(2);
    expect(plan.days.every((d) => d.items.length === 5 && d.kcal > 0)).toBe(true);
    expect(await routines.getRoutine(userId)).toBeNull(); // proponer no guarda

    const saved = await routines.setRoutine(userId, {
      name: plan.name, weeks: 2,
      items: plan.days.flatMap((d) => d.items.map((i) => ({ weekday: d.weekday, exerciseId: i.exercise.id, minutes: i.minutes, sets: i.sets, reps: i.reps }))),
    });
    expect(saved).toMatchObject({ name: plan.name, endsOn: routines.routineEndDate(today, 2), expired: false });
    expect(saved.items).toHaveLength(10);
    const todayPlan = await routines.routineToday(userId);
    expect(todayPlan).toMatchObject({ expired: false, endsOn: saved.endsOn });
    expect(todayPlan.items).toHaveLength(5);
  });

  it('editar sin decir vigencia la conserva; null la quita', async () => {
    const before = (await routines.getRoutine(userId))!;
    const items = before.items.slice(0, 2).map((i) => ({ weekday: i.weekday, exerciseId: i.exercise.id, minutes: i.minutes, sets: i.sets, reps: i.reps }));
    expect((await routines.setRoutine(userId, { name: 'Retocada', items })).endsOn).toBe(before.endsOn);
    expect((await routines.setRoutine(userId, { name: 'Retocada', items, weeks: null })).endsOn).toBeNull();
    expect((await routines.setRoutine(userId, { name: 'Retocada', items, weeks: 1 })).endsOn).toBe(routines.routineEndDate(today, 1));
  });

  it('caducada: sigue guardada, no propone nada, no se confirma, y renovarla la reactiva', async () => {
    await prisma.routine.update({ where: { userId }, data: { endsOn: time.addDays(today, -1) } });
    const routine = (await routines.getRoutine(userId))!;
    expect(routine).toMatchObject({ expired: true, name: 'Retocada' });
    expect(routine.items.length).toBeGreaterThan(0);
    expect(await routines.routineToday(userId)).toMatchObject({ routineName: 'Retocada', expired: true, items: [] });
    await expect(routines.confirmRoutineToday(userId)).rejects.toThrow(/terminó/);

    const items = routine.items.map((i) => ({ weekday: i.weekday, exerciseId: i.exercise.id, minutes: i.minutes, sets: i.sets, reps: i.reps }));
    expect(await routines.setRoutine(userId, { name: routine.name, items, weeks: 4 })).toMatchObject({ expired: false, endsOn: routines.routineEndDate(today, 4) });
    expect((await routines.routineToday(userId)).expired).toBe(false);
  });

  it('el último día de vigencia todavía vale', async () => {
    await prisma.routine.update({ where: { userId }, data: { endsOn: today } });
    expect((await routines.getRoutine(userId))!.expired).toBe(false);
  });
});
