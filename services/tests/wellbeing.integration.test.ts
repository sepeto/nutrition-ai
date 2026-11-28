// Suplementos, sueño, carga por periodo, resumen de entrenamiento y avisos contra el PostgreSQL real, con un emisor de
// avisos simulado (no sale nada a la red). Crea su usuario y su ejercicio y los borra.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nutrition/database';
import { profile, push, reminders, time, training, users, wellbeing, workouts, type PushSender } from '../src/index';

const NAME = 'Bienestar de prueba fuerza';
const strength = { name: NAME, estimate: { kind: 'STRENGTH' as const, met: 5, primaryMuscles: ['pecho' as const], secondaryMuscles: ['triceps' as const] } };

let userId: string;
let today: string;
const sentTo: string[] = [];
let gone = new Set<string>();
const sender: PushSender = {
  enabled: true, publicKey: 'clave-de-prueba',
  send: async (target) => {
    if (gone.has(target.endpoint)) return 'gone';
    sentTo.push(target.endpoint);
    return 'ok';
  },
};
const sub = (n: number) => ({ endpoint: `https://push.example.test/bienestar-${n}`, keys: { p256dh: 'p'.repeat(40), auth: 'a'.repeat(20) } });

beforeAll(async () => {
  userId = (await prisma.user.create({ data: { name: 'test-bienestar' } })).id;
  today = time.today('Europe/Madrid');
});
afterAll(async () => {
  await prisma.user.delete({ where: { id: userId } }); // en cascada: suplementos, sueño, suscripciones, avisos, sesiones
  await prisma.exerciseCatalog.deleteMany({ where: { normalizedName: { startsWith: 'bienestar de prueba' } } });
  await prisma.$disconnect();
});

describe('suplementos y sueño', () => {
  it('marcar la creatina es una fila por día: repetir no duplica y desmarcar la quita', async () => {
    await wellbeing.setSupplement(userId, 'creatina', { taken: true, doseG: 5 });
    const again = await wellbeing.setSupplement(userId, 'creatina', { taken: true });
    expect(again.supplements.find((s) => s.supplement === 'creatina')).toMatchObject({ taken: true, doseG: 5, daysLast7: 1 });
    expect(await prisma.supplementLog.count({ where: { userId } })).toBe(1);
    await wellbeing.setSupplement(userId, 'creatina', { taken: true, date: time.addDays(today, -1) });
    expect((await wellbeing.getWellbeing(userId, today)).supplements[0]).toMatchObject({ supplement: 'creatina', daysLast7: 2 });
    const off = await wellbeing.setSupplement(userId, 'creatina', { taken: false });
    expect(off.supplements[0]).toMatchObject({ taken: false, daysLast7: 1 });
  });

  it('rechaza suplementos fuera de la lista, días futuros y horas imposibles', async () => {
    await expect(wellbeing.setSupplement(userId, 'bcaa', { taken: true })).rejects.toThrow(/Suplemento desconocido/);
    await expect(wellbeing.setSupplement(userId, 'creatina', { taken: true, date: time.addDays(today, 1) })).rejects.toThrow(/futuro/);
    await expect(wellbeing.setSleep(userId, 30)).rejects.toThrow(RangeError);
  });

  it('el sueño se apunta por noche, se corrige y da la media de 7 días', async () => {
    await wellbeing.setSleep(userId, 6, time.addDays(today, -1));
    await wellbeing.setSleep(userId, 7);
    const w = await wellbeing.setSleep(userId, 8);
    expect(w.sleep).toEqual({ hours: 8, avg7: 7, nights7: 2 });
    expect((await wellbeing.setSleep(userId, null)).sleep).toEqual({ hours: null, avg7: 6, nights7: 1 });
  });
});

describe('carga por periodo y resumen de entrenamiento', () => {
  it('la semana trae el periodo anterior y el mes escala la zona', async () => {
    await users.logWeight(userId, 80);
    await workouts.logWorkout(userId, { entries: [{ ...strength, sets: 4, reps: 10, weightKg: 40 }] }, { localDate: time.addDays(today, -9) });
    await workouts.logWorkout(userId, { entries: [{ ...strength, sets: 4, reps: 10, weightKg: 42.5 }] }, { localDate: time.addDays(today, -2) });
    await workouts.logWorkout(userId, { entries: [{ ...strength, sets: 2, reps: 10, weightKg: 42.5 }] });
    const week = await workouts.weekExercise(userId, today);
    expect(week).toMatchObject({ period: '7d', days: 7, sessions: 2, setsReference: { min: 10, max: 20 } });
    expect(week.muscles.find((m) => m.muscle === 'pecho')).toMatchObject({ sets: 6, level: 2 });
    expect(week.previousSets.pecho).toBe(4);
    expect(week.previousSets.triceps).toBe(2);
    const month = await workouts.weekExercise(userId, today, '30d');
    expect(month).toMatchObject({ period: '30d', days: 30, sessions: 3 });
    expect(month.muscles.find((m) => m.muscle === 'pecho')).toMatchObject({ sets: 10, level: 1 });
    expect(month.setsReference.min).toBe(43); // 10 × 30/7
  });

  it('con 3 días de fuerza en 14, la proteína sugerida sube y el resumen lo cuenta todo', async () => {
    expect(await profile.strengthDaysPerWeek(userId)).toBe(1.5);
    await workouts.logWorkout(userId, { entries: [{ ...strength, sets: 3, reps: 10, weightKg: 40 }] }, { localDate: time.addDays(today, -5) });
    expect(await profile.strengthDaysPerWeek(userId)).toBe(2);
    const t = await training.getTrainingSummary(userId, today);
    expect(t).toMatchObject({ days: 7, sessions: 3, strengthDays: 3, leastWorked: 'hombros' });
    expect(t.muscles.find((m) => m.muscle === 'pecho')).toMatchObject({ sets: 9, previousSets: 4, zone: 'below' });
    expect(t.muscles.find((m) => m.muscle === 'gemelos')).toMatchObject({ zone: 'none' });
    expect(t.progress).toHaveLength(1);
    expect(t.progress[0]).toMatchObject({ exercise: NAME, sessions: 3, trend: 'down', last: { sets: 2, weightKg: 42.5 }, previous: { sets: 4, weightKg: 42.5 } });
    expect(t.protein).toMatchObject({ perKgTarget: 1.8, strengthTraining: true, targetG: 144, strengthDaysLogged: 0, avgOnStrengthDaysG: null });
    expect(t.creatine).toEqual({ daysTaken: 1, days: 7 });
    expect(t.sleep).toEqual({ avgHours: 6, nights: 1 });
    expect(t.weight).toMatchObject({ latestKg: 80, changeKg: null });
  });
});

describe('avisos al móvil', () => {
  it('suscribir es idempotente por dispositivo y la configuración de fábrica se puede cambiar', async () => {
    await push.subscribe(userId, sub(1), 'navegador de prueba');
    await push.subscribe(userId, sub(1));
    await push.subscribe(userId, sub(2));
    const state = await push.pushState(userId, sender);
    expect(state).toMatchObject({ enabled: true, devices: 2, reminders: { overGoal: true, breakfast: '12:00', lunch: '17:00', dinner: '23:00' } });
    await push.setReminders(userId, { overGoal: true, breakfast: '12:00', lunch: null, dinner: null });
    expect((await push.getReminders(userId)).lunch).toBeNull();
    await expect(push.setReminders(userId, { overGoal: true, breakfast: '25:00', lunch: null, dinner: null })).rejects.toThrow();
  });

  it('una pasada a las 12:10 sin desayuno avisa una vez; la siguiente ya no, y el dispositivo que no existe se borra', async () => {
    // 12:10 de hoy en Madrid, sea horario de verano o de invierno.
    const noon = new Date(`${today}T12:10:00${new Intl.DateTimeFormat('en', { timeZone: 'Europe/Madrid', timeZoneName: 'longOffset' }).format(new Date(`${today}T12:00:00Z`)).split('GMT')[1] || '+00:00'}`);
    expect(time.nutritionDay(noon, 'Europe/Madrid')).toEqual({ date: today, minutes: 730 });
    gone = new Set([sub(2).endpoint]);
    sentTo.length = 0;
    expect(await reminders.runReminders(sender, noon, [userId])).toEqual({ users: 1, sent: 1 });
    expect(sentTo.filter((e) => e.includes('bienestar-'))).toEqual([sub(1).endpoint]);
    expect(await prisma.reminderSent.findMany({ where: { userId }, select: { kind: true, localDate: true } })).toEqual([{ kind: 'breakfast', localDate: today }]);
    expect(await prisma.pushSubscription.count({ where: { userId } })).toBe(1);
    sentTo.length = 0;
    expect(await reminders.runReminders(sender, noon, [userId])).toEqual({ users: 1, sent: 0 });
    expect(sentTo.filter((e) => e.includes('bienestar-'))).toEqual([]);
  });

  it('sin claves en el servidor no se envía nada', async () => {
    expect(await reminders.runReminders({ ...sender, enabled: false })).toEqual({ users: 0, sent: 0 });
    expect(await push.sendToUser(userId, { title: 't', body: 'b' }, { ...sender, enabled: false })).toBe(0);
  });
});
