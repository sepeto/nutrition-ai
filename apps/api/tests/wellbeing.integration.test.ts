// Suplementos, sueño, avisos y periodo de la carga por músculo, por HTTP contra el PostgreSQL real. El emisor de
// avisos es simulado (nada sale a la red). Crea su usuario y lo borra.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InjectOptions } from 'fastify';
import { prisma } from '@nutrition/database';
import { auth, disabledPushSender, mockSpeechToText, type PushSender } from '@nutrition/services';
import type { PushStateDTO, WeeklyExerciseDTO, WellbeingDTO } from '@nutrition/shared';
import { buildApp } from '../src/app';

const RUN = Date.now().toString(36);
const USER = { email: `uno@test-bienestar-${RUN}.local`, password: 'clave-bienestar-123' };
const delivered: { endpoint: string; title: string }[] = [];
const pushSender: PushSender = { enabled: true, publicKey: 'clave-publica-de-prueba', send: async (t, p) => { delivered.push({ endpoint: t.endpoint, title: p.title }); return 'ok'; } };
const SUB = { endpoint: `https://push.example.test/api-${RUN}`, keys: { p256dh: 'p'.repeat(40), auth: 'a'.repeat(20) } };

let app: Awaited<ReturnType<typeof buildApp>>;
let cookie = '';
const call = (opts: string | InjectOptions) => {
  const o: InjectOptions = typeof opts === 'string' ? { url: opts } : opts;
  return app.inject({ ...o, headers: { ...(o.headers ?? {}), cookie } });
};
const send = (method: 'POST' | 'PUT', url: string, payload?: object) => call({ method, url, ...(payload ? { payload } : {}) });

beforeAll(async () => {
  app = await buildApp({ stt: mockSpeechToText, pushSender });
  await auth.createUser({ ...USER, name: 'Bienestar API' });
  cookie = String((await app.inject({ method: 'POST', url: '/api/auth/login', payload: USER, headers: { 'x-forwarded-for': '203.0.113.77' } })).headers['set-cookie']).split(';')[0]!;
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: USER.email } });
  await app.close();
  await prisma.$disconnect();
});

describe('suplementos y sueño por HTTP', () => {
  it('exige sesión', async () => {
    expect((await app.inject('/api/wellbeing')).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/push/subscribe', payload: SUB })).statusCode).toBe(401);
  });

  it('marca la creatina, apunta el sueño y lo devuelve en el día', async () => {
    expect((await send('PUT', '/api/wellbeing/supplements/creatina', { taken: true })).statusCode).toBe(200);
    expect((await send('PUT', '/api/wellbeing/sleep', { hours: 7.5 })).statusCode).toBe(200);
    const w = (await call('/api/wellbeing')).json() as WellbeingDTO;
    expect(w.supplements[0]).toMatchObject({ supplement: 'creatina', taken: true, daysLast7: 1 });
    expect(w.sleep).toMatchObject({ hours: 7.5, nights7: 1 });
  });

  it('400 con mensaje para la persona: suplemento desconocido, horas imposibles, fecha que no existe', async () => {
    const bad = await send('PUT', '/api/wellbeing/supplements/quemagrasas', { taken: true });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toMatch(/Suplemento desconocido/);
    expect((await send('PUT', '/api/wellbeing/sleep', { hours: 40 })).statusCode).toBe(400);
    expect((await call('/api/wellbeing?date=2026-02-31')).statusCode).toBe(400);
  });
});

describe('avisos por HTTP', () => {
  it('estado, suscripción, configuración y aviso de prueba', async () => {
    expect((await call('/api/push')).json()).toMatchObject({ enabled: true, publicKey: 'clave-publica-de-prueba', devices: 0 });
    const none = await send('POST', '/api/push/test');
    expect(none.statusCode).toBe(400);
    expect(((await send('POST', '/api/push/subscribe', SUB)).json() as PushStateDTO).devices).toBe(1);
    expect((await send('PUT', '/api/push/reminders', { overGoal: false, breakfast: '11:30', lunch: null, dinner: '22:45' })).statusCode).toBe(200);
    expect(((await call('/api/push')).json() as PushStateDTO).reminders).toEqual({ overGoal: false, breakfast: '11:30', lunch: null, dinner: '22:45' });
    expect((await send('PUT', '/api/push/reminders', { overGoal: false, breakfast: 'a las doce', lunch: null, dinner: null })).statusCode).toBe(400);
    expect((await send('POST', '/api/push/test')).json()).toEqual({ delivered: 1 });
    expect(delivered.at(-1)).toMatchObject({ endpoint: SUB.endpoint, title: 'Nutrition AI' });
    expect(((await send('POST', '/api/push/unsubscribe', { endpoint: SUB.endpoint })).json() as PushStateDTO).devices).toBe(0);
  });

  it('sin claves en el servidor la web lo sabe y no se puede suscribir', async () => {
    const off = await buildApp({ stt: mockSpeechToText, pushSender: disabledPushSender });
    const headers = { cookie };
    expect((await off.inject({ url: '/api/push', headers })).json()).toMatchObject({ enabled: false, publicKey: null });
    expect((await off.inject({ method: 'POST', url: '/api/push/subscribe', payload: SUB, headers })).statusCode).toBe(400);
    await off.close();
  });
});

describe('carga por músculo con periodo', () => {
  it('por defecto 7 días; admite semana y mes naturales y rechaza otros', async () => {
    const week = (await call('/api/exercise/week')).json() as WeeklyExerciseDTO;
    expect(week).toMatchObject({ period: '7d', days: 7, setsReference: { min: 10, max: 20 } });
    const month = (await call('/api/exercise/week?period=month&end=2026-11-28')).json() as WeeklyExerciseDTO;
    expect(month).toMatchObject({ period: 'month', from: '2026-11-01', to: '2026-11-28', days: 28, previousFrom: '2026-10-01', previousTo: '2026-10-31', setsReference: { min: 40, max: 80 } });
    expect(((await call('/api/exercise/week?period=week&end=2026-11-28')).json() as WeeklyExerciseDTO).from).toBe('2026-11-23');
    expect((await call('/api/exercise/week?period=year')).statusCode).toBe(400);
  });
});
