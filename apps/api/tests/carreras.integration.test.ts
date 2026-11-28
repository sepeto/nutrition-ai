// Lo que encontró el juez de rigor, por HTTP y contra el PostgreSQL real: peticiones gemelas lanzadas a la vez (ni un 500,
// ni sesiones o mensajes duplicados, ni sesiones vacías), fechas imposibles (400 en español), topes de cantidad, vista
// previa con el peso de la sesión y recuperar una rutina borrada (409). Crea sus usuarios y los borra.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { InjectOptions } from 'fastify';
import { prisma } from '@nutrition/database';
import { auth, meals, mockSpeechToText, time } from '@nutrition/services';
import type { ChatMessageDTO, ExerciseDTO, ExerciseDayDTO, ExercisePreviewDTO, MealDTO, WorkoutDTO } from '@nutrition/shared';
import { buildApp } from '../src/app';

let app: Awaited<ReturnType<typeof buildApp>>;
// Únicos por ejecución: otra pasada de la suite a la vez no pisa estos datos.
const RUN = Date.now().toString(36);
const DOMAIN = `@test-carreras-${RUN}.local`;
const MAIN = { email: `uno${DOMAIN}`, password: 'clave-carreras-123' };
const OTHER = { email: `otro${DOMAIN}`, password: 'clave-carreras-456' };
const FOOD = `carrera api de prueba ${RUN}`;
let cookie = '';
let otherCookie = '';
let userId = '';
let pushups: ExerciseDTO;
let boxing: ExerciseDTO;

const call = (opts: string | InjectOptions, as = cookie) => {
  const o: InjectOptions = typeof opts === 'string' ? { url: opts } : opts;
  return app.inject({ ...o, headers: { ...(o.headers ?? {}), cookie: as } });
};
const post = (url: string, payload?: object, as = cookie) => call({ method: 'POST', url, ...(payload ? { payload } : {}) }, as);
/** N peticiones iguales lanzadas a la vez. */
const together = <T>(n: number, fn: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));
const messages = async () => (await call('/api/chat/messages')).json() as ChatMessageDTO[];
const cleanUsers = () => prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });

// Varias llamadas a la vez contra la base de datos real: con la máquina cargada tardan bastante más que un test normal.
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 });

beforeAll(async () => {
  app = await buildApp({ stt: mockSpeechToText });
  await cleanUsers();
  userId = (await auth.createUser({ ...MAIN, name: 'Carreras uno' })).id;
  await auth.createUser({ ...OTHER, name: 'Carreras otro' });
  const login = async (u: { email: string; password: string }) =>
    String((await app.inject({ method: 'POST', url: '/api/auth/login', payload: u, headers: { 'x-forwarded-for': '203.0.113.99' } })).headers['set-cookie']).split(';')[0]!;
  cookie = await login(MAIN);
  otherCookie = await login(OTHER);
  const catalog = (await call('/api/exercise/catalog')).json() as ExerciseDTO[];
  pushups = catalog.find((e) => e.name === 'Flexiones')!;
  boxing = catalog.find((e) => e.name === 'Boxeo con saco')!;
});
afterAll(async () => {
  await cleanUsers(); // en cascada: sesiones, rutina, comidas, mensajes
  await prisma.foodCatalog.deleteMany({ where: { normalizedName: { startsWith: FOOD } } });
  await app.close();
  await prisma.$disconnect();
});

describe('fechas imposibles', () => {
  it('una fecha que no existe da 400 con mensaje en español, nunca 500 ni un día vacío', async () => {
    for (const url of ['/api/day?date=', '/api/exercise/day?date=', '/api/exercise/week?end=', '/api/quality/week?end=', '/api/range?end=']) {
      for (const bad of ['2026-13-45', '2026-02-31']) {
        const res = await call(url + bad);
        expect(res.statusCode, url + bad).toBe(400);
        expect(res.json(), url + bad).toMatchObject({ error: 'Datos no válidos', details: [expect.stringContaining('Esa fecha no existe en el calendario')] });
      }
      expect((await call(`${url}2026-02-28`)).statusCode, url).toBe(200);
    }
    const res = await post('/api/exercise/workouts', { date: '2026-02-31', entries: [{ exerciseId: boxing.id, minutes: 10 }] });
    expect(res.statusCode).toBe(400);
    expect(res.json().details.join(' ')).toContain('Esa fecha no existe en el calendario');
    expect(res.body).not.toContain('Invalid time value');
  });
});

describe('peticiones gemelas a la vez', () => {
  it('apuntar la misma sesión 5 veces: cinco 200 con la misma sesión', async () => {
    const payload = { clientRequestId: 'carrera-api-1', entries: [{ exerciseId: pushups.id, sets: 3, reps: 15 }, { exerciseId: boxing.id, minutes: 60 }] };
    const results = await together(5, () => post('/api/exercise/workouts', payload));
    expect(results.map((r) => r.statusCode)).toEqual([200, 200, 200, 200, 200]);
    expect(new Set(results.map((r) => (r.json() as WorkoutDTO).id)).size).toBe(1);
    expect(((await call('/api/exercise/day')).json() as ExerciseDayDTO).workouts).toHaveLength(1);
  });

  it('corregir a la vez series y repeticiones no se pisan; quitar a la vez los dos ejercicios no deja una sesión vacía', async () => {
    const w = ((await call('/api/exercise/day')).json() as ExerciseDayDTO).workouts[0]!;
    const entryId = w.entries[0]!.id;
    const patches = await Promise.all([{ sets: 5 }, { reps: 20 }].map((payload) => call({ method: 'PATCH', url: `/api/exercise/entries/${entryId}`, payload })));
    expect(patches.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(((await call(`/api/exercise/workouts/${w.id}`)).json() as WorkoutDTO).entries[0]).toMatchObject({ sets: 5, reps: 20 });

    const deletes = await Promise.all(w.entries.map((e) => call({ method: 'DELETE', url: `/api/exercise/entries/${e.id}` })));
    expect(deletes.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(deletes.some((r) => r.json().workout === null)).toBe(true);
    expect((await call(`/api/exercise/workouts/${w.id}`)).statusCode).toBe(404);
    expect(((await call('/api/exercise/day')).json() as ExerciseDayDTO).workouts).toEqual([]);
    // Queda borrada con su último ejercicio dentro: «Deshacer» la devuelve con uno.
    const back = await post(`/api/exercise/workouts/${w.id}/restore`);
    expect(back.statusCode).toBe(200);
    expect((back.json() as WorkoutDTO).entries).toHaveLength(1);
    await call({ method: 'DELETE', url: `/api/exercise/workouts/${w.id}` });
  });

  it('confirmar la rutina 5 veces: una sesión y UN par de mensajes; recuperar la borrada con otra viva da 409', async () => {
    const weekday = ((await call('/api/exercise/day')).json() as ExerciseDayDTO).routine.weekday;
    expect((await call({ method: 'PUT', url: '/api/exercise/routine', payload: { name: 'Rutina carreras', items: [{ weekday, exerciseId: pushups.id, sets: 3, reps: 15 }] } })).statusCode).toBe(200);
    const before = (await messages()).length;
    const results = await together(5, () => post('/api/exercise/routine/confirm'));
    expect(results.map((r) => r.statusCode)).toEqual([200, 200, 200, 200, 200]);
    const ids = new Set(results.map((r) => (r.json() as WorkoutDTO).id));
    expect(ids.size).toBe(1);
    const after = await messages();
    expect(after.length).toBe(before + 2);
    expect(after.filter((m) => m.text.startsWith('Rutina de hoy hecha'))).toHaveLength(1);

    const [first] = [...ids];
    await call({ method: 'DELETE', url: `/api/exercise/workouts/${first}` });
    const second = (await post('/api/exercise/routine/confirm')).json() as WorkoutDTO;
    expect(second.id).not.toBe(first);
    const conflict = await post(`/api/exercise/workouts/${first}/restore`);
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().error).toContain('ya hay otra rutina confirmada');
    expect(((await call('/api/exercise/day')).json() as ExerciseDayDTO).workouts.map((x) => x.id)).toEqual([second.id]);
    await call({ method: 'DELETE', url: `/api/exercise/workouts/${second.id}` });
    expect((await post(`/api/exercise/workouts/${first}/restore`)).statusCode).toBe(200);
    await call({ method: 'DELETE', url: `/api/exercise/workouts/${first}` });
    await call({ method: 'DELETE', url: '/api/exercise/routine' });
  });

  it('repetir la misma comida 5 veces: una copia y UN par de mensajes', async () => {
    const original = await meals.logMeal(userId, { name: 'Bocadillo de carreras', items: [{ name: `${FOOD} pan`, grams: 100, estimatedPer100: { kcal: 250, proteinG: 8, carbsG: 50, fatG: 2 } }] });
    const before = (await messages()).length;
    const results = await together(5, () => post(`/api/meals/${original.id}/repeat`, { clientRequestId: 'toque-carreras-api' }));
    expect(results.map((r) => r.statusCode)).toEqual([200, 200, 200, 200, 200]);
    expect(new Set(results.map((r) => (r.json() as MealDTO).id)).size).toBe(1);
    const after = await messages();
    expect(after.length).toBe(before + 2);
    expect(after.filter((m) => m.text.startsWith('Lo de siempre'))).toHaveLength(1);
    expect(await prisma.meal.count({ where: { userId } })).toBe(2);
  });
});

describe('vista previa y topes', () => {
  it('`workoutId` en la vista previa: el peso de esa sesión; una sesión ajena, 404', async () => {
    const today = time.today('Europe/Madrid');
    await prisma.weightLog.create({ data: { userId, localDate: time.addDays(today, -2), weightKg: 70 } });
    const w = (await post('/api/exercise/workouts', { entries: [{ exerciseId: pushups.id, sets: 3, reps: 15 }] })).json() as WorkoutDTO;
    await prisma.weightLog.create({ data: { userId, localDate: time.addDays(today, -1), weightKg: 100 } });

    const entries = [{ exerciseId: boxing.id, minutes: 60 }];
    const now = (await post('/api/exercise/preview', { entries })).json() as ExercisePreviewDTO;
    const inSession = (await post('/api/exercise/preview', { entries, workoutId: w.id })).json() as ExercisePreviewDTO;
    expect(now).toMatchObject({ kcal: 450, bodyWeightKg: 100 }); // 4,5 × 100: lo que saldría en una sesión nueva
    expect(inSession).toMatchObject({ kcal: 315, bodyWeightKg: 70 }); // 4,5 × 70: lo que se va a guardar en esta
    const saved = (await post(`/api/exercise/workouts/${w.id}/entries`, entries[0])).json() as WorkoutDTO;
    expect(saved.entries.at(-1)!.kcal).toBe(315);
    expect((await post('/api/exercise/preview', { entries, workoutId: w.id }, otherCookie)).statusCode).toBe(404);
    expect((await post('/api/exercise/preview', { entries, workoutId: 'no-existe' })).statusCode).toBe(404);
    await call({ method: 'DELETE', url: `/api/exercise/workouts/${w.id}` });
  });

  it('cantidades absurdas: 400 con un mensaje claro', async () => {
    const absurd = await post('/api/exercise/workouts', { entries: [{ exerciseId: pushups.id, sets: 100, reps: 1000 }] });
    expect(absurd.statusCode).toBe(400);
    expect(absurd.json().details.join(' | ')).toMatch(/Como mucho 30 series por ejercicio.*Como mucho 300 repeticiones por serie/);
    expect((await post('/api/exercise/preview', { entries: [{ exerciseId: boxing.id, minutes: 481 }] })).statusCode).toBe(400);
    const session = await post('/api/exercise/workouts', { entries: [{ exerciseId: boxing.id, minutes: 400 }, { exerciseId: boxing.id, minutes: 400 }] });
    expect(session.statusCode).toBe(400);
    expect(session.json().error).toBe('La sesión sumaría 13,3 h de ejercicio; como mucho 12 h por sesión. Repártela en varias o revisa las cantidades.');
    expect(((await call('/api/exercise/day')).json() as ExerciseDayDTO).workouts).toEqual([]);
  });
});
