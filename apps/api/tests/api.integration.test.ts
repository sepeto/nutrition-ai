// Integración de la API con el agente simulado (AGENT_MODE=mock): HTTP → harness → servicios → PostgreSQL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InjectOptions } from 'fastify';
import { prisma } from '@nutrition/database';
import { auth, catalog, meals, mockSpeechToText, time } from '@nutrition/services';
import type { ChatMessageDTO, ChatStreamEvent, DayDTO, ExerciseDTO, ExerciseDayDTO, ExercisePreviewDTO, MealDTO, MuscleFocusDTO, RecentExerciseDTO, RoutineDTO, UsualMealDTO, WeeklyExerciseDTO, WeeklyQualityDTO, WorkoutDTO } from '@nutrition/shared';
import { MUSCLES } from '@nutrition/shared';
import { buildApp } from '../src/app';
import { resetLoginThrottle } from '../src/lib/auth';

let app: Awaited<ReturnType<typeof buildApp>>;
const created: string[] = [];
type InjectOpts = InjectOptions;

// Usuarios de prueba: un administrador y uno normal. Se borran al acabar (en cascada, con sus comidas y sesiones).
const DOMAIN = '@test-api.local';
const ADMIN = { email: `admin${DOMAIN}`, password: 'clave-admin-123' };
const USER = { email: `normal${DOMAIN}`, password: 'clave-normal-123' };
let adminCookie = '';
let userCookie = '';

function login(email: string, password: string) {
  return app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password }, headers: { 'x-forwarded-for': '203.0.113.7' } });
}
const cookieOf = (res: { headers: Record<string, unknown> }) => String(res.headers['set-cookie']).split(';')[0]!;

/** Petición con sesión; por defecto como administrador (lo que hacían todos los tests antes del login). */
function call(opts: string | InjectOpts, cookie = adminCookie) {
  const o: InjectOpts = typeof opts === 'string' ? { url: opts } : opts;
  return app.inject({ ...o, headers: { ...(o.headers ?? {}), cookie } });
}

const cleanUsers = () => prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });

beforeAll(async () => {
  app = await buildApp({ stt: mockSpeechToText });
  await cleanUsers();
  await auth.createUser({ ...ADMIN, name: 'Admin test', isAdmin: true });
  await auth.createUser({ ...USER, name: 'Normal test' });
  adminCookie = cookieOf(await login(ADMIN.email, ADMIN.password));
  userCookie = cookieOf(await login(USER.email, USER.password));
});
afterAll(async () => {
  await prisma.meal.deleteMany({ where: { id: { in: created } } });
  await cleanUsers();
  await prisma.chatMessage.deleteMany({ where: { text: { contains: '[test-api]' } } });
  await prisma.chatMessage.deleteMany({ where: { text: { startsWith: '[simulado]' } } });
  await prisma.agentRun.deleteMany({ where: { model: 'mock' } });
  await app.close();
  await prisma.$disconnect();
});

function multipart(text: string) {
  const b = 'x-test-boundary';
  return { headers: { 'content-type': `multipart/form-data; boundary=${b}` }, payload: `--${b}\r\nContent-Disposition: form-data; name="text"\r\n\r\n${text}\r\n--${b}--\r\n` };
}
const events = (body: string) => body.split('\n\n').filter((c) => c.startsWith('data: ')).map((c) => JSON.parse(c.slice(6)) as ChatStreamEvent);

function audioPart(mediaType: string, bytes = 'x'.repeat(64000)) {
  const b = 'x-test-boundary';
  return { headers: { 'content-type': `multipart/form-data; boundary=${b}` }, payload: `--${b}\r\nContent-Disposition: form-data; name="audio"; filename="nota"\r\nContent-Type: ${mediaType}\r\n\r\n${bytes}\r\n--${b}--\r\n` };
}

describe('API', () => {
  it('logs: el navegador manda los suyos y se pueden seguir por id', async () => {
    const res = await call({ method: 'POST', url: '/api/client-log', payload: { entries: [{ level: 'warn', msg: 'chat: fallo de red o respuesta cortada [test-api]', clientId: 'testclient123', data: { phase: 'stream' } }] } }, userCookie);
    expect(res.statusCode).toBe(204);
    const byId = (await call('/api/logs?id=testclient123&level=info')).json() as { msg: string; src: string; user: string; phase: string }[];
    expect(byId[0]).toMatchObject({ msg: 'chat: fallo de red o respuesta cortada [test-api]', src: 'web', user: 'Normal test', phase: 'stream' });
    expect(((await call('/api/logs?src=web&q=[test-api]')).json() as unknown[]).length).toBeGreaterThan(0);
    expect((await call({ method: 'POST', url: '/api/client-log', payload: { entries: [] } }, userCookie)).statusCode).toBe(400);
    expect((await call('/api/logs', userCookie)).statusCode).toBe(403);
  });

  it('el X-Request-Id del navegador es el reqId de los logs del servidor', async () => {
    const m = multipart('[test-api] he comido una manzana');
    await call({ method: 'POST', url: '/api/chat', payload: m.payload, headers: { ...m.headers, 'x-request-id': 'reqtest-abc123' } });
    const lines = (await call('/api/logs?id=reqtest-abc123&level=info')).json() as { msg: string }[];
    expect(lines.map((l) => l.msg)).toEqual(expect.arrayContaining(['mensaje recibido', 'turno de chat']));
  });

  it('evaluaciones: resumen por agente, solo para administradores', async () => {
    const res = await call('/api/evaluations?days=7');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ days: 7, byAgent: expect.any(Array), verdicts: expect.any(Array) });
    expect((await call('/api/evaluations', userCookie)).statusCode).toBe(403);
  });

  it('nota de voz: devuelve el texto sin registrar nada y rechaza lo que no es audio', async () => {
    expect((await call('/api/transcribe', userCookie)).json()).toEqual({ enabled: true });
    const ok = await call({ method: 'POST', url: '/api/transcribe', ...audioPart('audio/webm;codecs=opus') }, userCookie);
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ text: 'he comido un plátano', audioSeconds: 2 });
    expect((await call({ method: 'POST', url: '/api/transcribe', ...audioPart('image/png') }, userCookie)).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/transcribe', ...audioPart('audio/webm') })).statusCode).toBe(401);
  });

  it('salud y metadatos', async () => {
    expect((await call('/api/health')).json()).toMatchObject({ ok: true, agentMode: 'mock' });
    expect((await call('/api/meta')).json().today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('un mensaje de chat registra la comida, emite la tarjeta y actualiza el dashboard', async () => {
    const res = await call({ method: 'POST', url: '/api/chat', ...multipart('[test-api] he comido pollo con arroz') });
    const evs = events(res.body);
    const artifact = evs.find((e) => e.type === 'artifact');
    expect(artifact).toMatchObject({ artifact: { type: 'meal' } });
    expect(evs.at(-1)?.type).toBe('done');
    const mealId = (artifact as { artifact: { mealId: string } }).artifact.mealId;
    created.push(mealId);

    const meal = (await call(`/api/meals/${mealId}`)).json() as MealDTO;
    expect(meal.items).toHaveLength(2);

    const day = (await call('/api/day')).json() as DayDTO;
    expect(day.meals.some((m) => m.id === mealId)).toBe(true);

    // Corrección desde el dashboard: cambia el total y conserva la estimación original.
    const item = meal.items[0]!;
    const patched = (await call({ method: 'PATCH', url: `/api/meal-items/${item.id}`, payload: { grams: item.grams + 50 } })).json() as MealDTO;
    expect(patched.totals.kcal).toBeGreaterThan(meal.totals.kcal);
    expect(patched.items[0]).toMatchObject({ gramsEstimated: item.grams, grams: item.grams + 50 });
  });

  it('«lo de siempre»: repetir crea la comida y sus dos mensajes de chat sin modelo, sin duplicar ni cruzar usuarios', async () => {
    const res = await call({ method: 'POST', url: '/api/chat', ...multipart('[test-api] he comido lo de siempre') });
    const originalId = (events(res.body).find((e) => e.type === 'artifact') as { artifact: { mealId: string } }).artifact.mealId;
    created.push(originalId);
    const original = (await call(`/api/meals/${originalId}`)).json() as MealDTO;
    const runsBefore = await prisma.agentRun.count();
    const messages = async () => (await call('/api/chat/messages')).json() as ChatMessageDTO[];
    const before = (await messages()).length;

    const repeat = (cookie = adminCookie, payload: unknown = { clientRequestId: 'toque-test-api-1' }) =>
      call({ method: 'POST', url: `/api/meals/${originalId}/repeat`, payload: payload as object }, cookie);
    const done = await repeat();
    expect(done.statusCode).toBe(200);
    const meal = done.json() as MealDTO;
    created.push(meal.id);
    expect(meal.id).not.toBe(originalId);
    expect(meal).toMatchObject({ name: original.name, source: 'REPEAT', totals: original.totals });
    expect(meal.items.map((i) => [i.food.id, i.grams])).toEqual(original.items.map((i) => [i.food.id, i.grams]));

    const after = await messages();
    expect(after.length).toBe(before + 2);
    expect(after.at(-2)).toMatchObject({ role: 'USER', text: `Lo de siempre: ${original.name}` });
    expect(after.at(-1)).toMatchObject({ role: 'ASSISTANT', artifacts: [{ type: 'meal', mealId: meal.id }], agents: [], turnId: null });
    expect(await prisma.agentRun.count()).toBe(runsBefore); // ningún agente ni juez ha trabajado

    // Reintento del mismo toque: misma comida y ni un mensaje más.
    expect((await repeat()).json().id).toBe(meal.id);
    expect((await messages()).length).toBe(before + 2);

    // Otro usuario no puede repetir una comida ajena, y nada aparece en su chat ni en su día.
    expect((await repeat(userCookie)).statusCode).toBe(404);
    expect(((await call('/api/chat/messages', userCookie)).json() as ChatMessageDTO[]).some((m) => m.text.startsWith('Lo de siempre'))).toBe(false);
    expect((await repeat(adminCookie, {})).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: `/api/meals/${originalId}/repeat`, payload: { clientRequestId: 'toque-test-api-2' } })).statusCode).toBe(401);

    // La original y su copia ya hacen una comida habitual; las listas son de cada uno.
    const usual = (await call('/api/meals/usual')).json() as UsualMealDTO[];
    expect(usual.find((u) => u.name === original.name)).toMatchObject({ mealId: meal.id, totals: original.totals });
    expect(usual.find((u) => u.name === original.name)!.times).toBeGreaterThanOrEqual(2);
    expect((await call('/api/meals/usual', userCookie)).json()).toEqual([]);
    expect((await call('/api/meals/usual-portions')).statusCode).toBe(200);
    expect((await call('/api/meals/usual-portions', userCookie)).json()).toEqual([]);
  });

  it('al llegar al tope de gasto del día el chat responde 429 y no registra nada', async () => {
    const user = await prisma.user.findFirstOrThrow({ where: { email: USER.email } });
    const before = await prisma.chatMessage.count({ where: { userId: user.id } });
    const run = await prisma.agentRun.create({ data: { turnId: 'test-api-tope', userId: user.id, agent: 'orchestrator', model: 'mock', costUsd: 1.2 } });
    const res = await call({ method: 'POST', url: '/api/chat', ...multipart('[test-api] he comido una pera') }, userCookie);
    await prisma.agentRun.delete({ where: { id: run.id } });
    expect(res.statusCode).toBe(429);
    expect(res.json().error).toMatch(/l.mite de uso de hoy/);
    expect(await prisma.chatMessage.count({ where: { userId: user.id } })).toBe(before);
    // El gasto de un usuario no bloquea a otro.
    expect((await call({ method: 'POST', url: '/api/chat', ...multipart('[test-api] he comido una pera') })).statusCode).toBe(200);
  });

  it('valida la entrada', async () => {
    expect((await call('/api/day?date=ayer')).statusCode).toBe(400);
    expect((await call({ method: 'PATCH', url: '/api/meal-items/no-existe', payload: { grams: 10 } })).statusCode).toBe(404);
    expect((await call({ method: 'POST', url: '/api/chat', ...multipart('   ') })).statusCode).toBe(400);
  });

  it('guarda y valida la configuración de modelos', async () => {
    const { config } = (await call('/api/settings/models')).json();
    expect(config.judges.metaModel).toBeDefined();
    expect((await call({ method: 'PUT', url: '/api/settings/models', payload: { ...config, agents: { ...config.agents, orchestrator: 'gpt-x' } } })).statusCode).toBe(400);
    expect((await call({ method: 'PUT', url: '/api/settings/models', payload: config })).statusCode).toBe(200);
  });
});

describe('login y permisos', () => {
  it('sin sesión todo /api/* responde 401, salvo salud y login', async () => {
    expect((await app.inject('/api/health')).statusCode).toBe(200);
    expect((await app.inject('/api/day')).statusCode).toBe(401);
    expect((await app.inject('/api/chat/messages')).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/day', headers: { cookie: 'nai_session=inventada' } })).statusCode).toBe(401);
  });

  it('la cookie es HttpOnly y SameSite; una contraseña mala no dice si el email existe', async () => {
    const ok = await login(USER.email.toUpperCase(), USER.password); // el email no distingue mayúsculas
    expect(ok.statusCode).toBe(200);
    expect(String(ok.headers['set-cookie'])).toMatch(/HttpOnly; SameSite=Lax/);
    const bad = await login(USER.email, 'mala-clave-999');
    const ghost = await login(`nadie${DOMAIN}`, 'mala-clave-999');
    expect(bad.statusCode).toBe(401);
    expect(ghost.json().error).toBe(bad.json().error);
    resetLoginThrottle();
  });

  it('el usuario normal no ve Modelos ni Monitor', async () => {
    expect((await call('/api/auth/me', userCookie)).json().user).toMatchObject({ email: USER.email, isAdmin: false });
    for (const url of ['/api/settings/models', '/api/usage', '/api/runs', '/api/turns', '/api/logs', '/api/harness', '/api/efficacy']) {
      expect((await call(url, userCookie)).statusCode, url).toBe(403);
    }
    expect((await call('/api/settings/models')).statusCode).toBe(200);
  });

  it('cada usuario solo ve sus comidas y su chat', async () => {
    const res = await call({ method: 'POST', url: '/api/chat', ...multipart('[test-api] he comido lentejas') });
    const mealId = (events(res.body).find((e) => e.type === 'artifact') as { artifact: { mealId: string } }).artifact.mealId;
    created.push(mealId);
    expect((await call(`/api/meals/${mealId}`)).statusCode).toBe(200);
    expect((await call(`/api/meals/${mealId}`, userCookie)).statusCode).toBe(404);
    expect((await call({ method: 'DELETE', url: `/api/meals/${mealId}` }, userCookie)).statusCode).toBe(404);
    const day = (await call('/api/day', userCookie)).json() as DayDTO;
    expect(day.meals.some((m) => m.id === mealId)).toBe(false);
    const msgs = (await call('/api/chat/messages', userCookie)).json() as { text: string }[];
    expect(msgs.some((m) => m.text.includes('lentejas'))).toBe(false);
  });

  it('cambiar la contraseña cierra las otras sesiones; cerrar sesión invalida la cookie', async () => {
    const other = cookieOf(await login(USER.email, USER.password));
    const change = (current: string, next: string) => call({ method: 'POST', url: '/api/auth/password', payload: { current, next } }, userCookie);
    expect((await change('no-es', 'nueva-clave-456')).statusCode).toBe(400);
    expect((await change(USER.password, 'corta')).statusCode).toBe(400);
    expect((await change(USER.password, 'nueva-clave-456')).statusCode).toBe(200);
    expect((await call('/api/day', other)).statusCode).toBe(401); // la otra sesión ha caído
    expect((await call('/api/day', userCookie)).statusCode).toBe(200); // la que hizo el cambio sigue dentro
    expect((await login(USER.email, 'nueva-clave-456')).statusCode).toBe(200);

    expect((await call({ method: 'POST', url: '/api/auth/logout' }, userCookie)).statusCode).toBe(200);
    expect((await call('/api/day', userCookie)).statusCode).toBe(401);
  });

  it('frena la fuerza bruta: tras 10 fallos desde una IP, 429', async () => {
    resetLoginThrottle();
    for (let i = 0; i < 10; i++) expect((await login(ADMIN.email, `mala-${i}-xxxx`)).statusCode).toBe(401);
    expect((await login(ADMIN.email, ADMIN.password)).statusCode).toBe(429);
    resetLoginThrottle();
  });
});

describe('ficha del usuario', () => {
  it('cada usuario tiene la suya; el objetivo sugerido se aplica desde la API', async () => {
    const me = cookieOf(await login(USER.email, 'nueva-clave-456')); // la sesión de userCookie se cerró en el bloque anterior
    const put = await call({ method: 'PUT', url: '/api/profile', payload: { heightCm: 172, birthDate: '1990-01-01', sex: 'FEMALE', activityLevel: 'LIGHT', goalType: 'MAINTAIN', restrictions: 'frutos secos' } }, me);
    expect(put.statusCode).toBe(200);
    expect((await call({ method: 'POST', url: '/api/goal/apply-suggested' }, me)).statusCode).toBe(400); // falta el peso
    await call({ method: 'POST', url: '/api/weights', payload: { weightKg: 64 } }, me);
    const got = (await call('/api/profile', me)).json();
    expect(got.profile).toMatchObject({ heightCm: 172, restrictions: 'frutos secos', weightKg: 64 });
    expect(got.suggested.goal.kcal).toBeGreaterThan(1200);
    const applied = (await call({ method: 'POST', url: '/api/goal/apply-suggested' }, me)).json();
    expect(applied).toEqual(got.suggested.goal);
    expect((await call('/api/profile')).json().profile.restrictions).not.toBe('frutos secos'); // el admin no ve la ficha de otro
    expect((await call({ method: 'PUT', url: '/api/profile', payload: { heightCm: 20 } }, me)).statusCode).toBe(400);
  });
});

describe('ejercicio', () => {
  it('rutina, confirmar hoy (sesión + dos mensajes, sin modelo ni duplicar), corregir, borrar y no cruzar usuarios', async () => {
    const other = cookieOf(await login(USER.email, 'nueva-clave-456'));
    const catalog = (await call('/api/exercise/catalog')).json() as ExerciseDTO[];
    expect(catalog.length).toBeGreaterThanOrEqual(40);
    const pushups = catalog.find((e) => e.name === 'Flexiones')!;
    const boxing = catalog.find((e) => e.name === 'Boxeo con saco')!;
    expect(pushups).toMatchObject({ kind: 'STRENGTH', primaryMuscles: ['pecho', 'triceps'], source: 'CATALOG' });

    // Sin rutina: nada que tocar ni que confirmar.
    expect((await call('/api/exercise/routine')).json()).toBeNull();
    const empty = (await call('/api/exercise/day')).json() as ExerciseDayDTO;
    expect(empty).toMatchObject({ kcal: 0, workouts: [], routine: { routineName: null, items: [], workoutId: null } });
    expect((await call({ method: 'POST', url: '/api/exercise/routine/confirm' })).statusCode).toBe(400);

    const weekday = empty.routine.weekday;
    const put = await call({ method: 'PUT', url: '/api/exercise/routine', payload: { name: 'Rutina test-api', items: [
      { weekday, exerciseId: boxing.id, minutes: 60 }, { weekday, exerciseId: pushups.id, sets: 3, reps: 15 }, { weekday: (weekday % 7) + 1, exerciseId: pushups.id, sets: 2, reps: 10 },
    ] } });
    expect(put.statusCode).toBe(200);
    expect((put.json() as RoutineDTO).items).toHaveLength(3);
    expect((await call({ method: 'PUT', url: '/api/exercise/routine', payload: { name: 'Mala', items: [{ weekday, exerciseId: pushups.id, minutes: 5, sets: 3, reps: 5 }] } })).statusCode).toBe(400);
    expect((await call({ method: 'PUT', url: '/api/exercise/routine', payload: { name: 'Mala', items: [{ weekday, exerciseId: 'no-existe', minutes: 5 }] } })).statusCode).toBe(404);
    const plan = ((await call('/api/exercise/day')).json() as ExerciseDayDTO).routine;
    expect(plan.items.map((i) => [i.exercise.name, i.done])).toEqual([['Boxeo con saco', false], ['Flexiones', false]]);

    const runsBefore = await prisma.agentRun.count();
    const messages = async (cookie = adminCookie) => (await call('/api/chat/messages', cookie)).json() as ChatMessageDTO[];
    const before = (await messages()).length;
    const confirm = () => call({ method: 'POST', url: '/api/exercise/routine/confirm' });
    const done = await confirm();
    expect(done.statusCode).toBe(200);
    const workout = done.json() as WorkoutDTO;
    // Sin peso anotado: 70 kg supuestos. Boxeo 4,5 × 70 × 1 = 315; flexiones 7 × 70 × 0,0375 + 70/30 = 20,7.
    expect(workout).toMatchObject({ source: 'ROUTINE', weightAssumed: true, bodyWeightKg: 70, kcal: 335.7 });
    expect(workout.entries.map((e) => e.kcal)).toEqual([315, 20.7]);

    const after = await messages();
    expect(after.length).toBe(before + 2);
    expect(after.at(-2)).toMatchObject({ role: 'USER', text: 'Rutina de hoy hecha: Boxeo con saco, Flexiones' });
    expect(after.at(-1)).toMatchObject({ role: 'ASSISTANT', text: 'Apuntado: Boxeo con saco, Flexiones (336 kcal).', artifacts: [{ type: 'workout', workoutId: workout.id }], agents: [], turnId: null });
    expect(await prisma.agentRun.count()).toBe(runsBefore); // ningún agente ni juez ha trabajado

    // Reintento: misma sesión y ni un mensaje más.
    expect((await confirm()).json().id).toBe(workout.id);
    expect((await messages()).length).toBe(before + 2);

    // El día: ejercicio, objetivo ajustado al 50 % y balance (ficha incompleta → dice qué falta).
    const day = (await call('/api/day')).json() as DayDTO;
    expect(day.exercise).toMatchObject({ kcal: 335.7, primaryMuscles: ['pecho', 'hombros', 'triceps', 'abdominales'] });
    expect(day.goalAdjusted).toEqual({ ...day.goal, kcal: day.goal.kcal + 168 });
    expect(day.energy).toMatchObject({ exerciseKcal: 336, bmrKcal: null, balanceKcal: null });
    expect(day.energy.missing).toContain('peso');
    const exDay = (await call('/api/exercise/day')).json() as ExerciseDayDTO;
    expect(exDay.routine).toMatchObject({ workoutId: workout.id });
    expect(exDay.routine.items.every((i) => i.done)).toBe(true);
    const week = (await call('/api/exercise/week')).json() as WeeklyExerciseDTO;
    expect(week).toMatchObject({ sessions: 1, cardioMinutes: 60 });
    expect(week.muscles.find((m) => m.muscle === 'pecho')!.sets).toBe(3);

    // Corregir una entrada recalcula; la entrada valida.
    const entryId = workout.entries[1]!.id;
    const patched = await call({ method: 'PATCH', url: `/api/exercise/entries/${entryId}`, payload: { sets: 4 } });
    expect((patched.json() as WorkoutDTO).entries[1]).toMatchObject({ sets: 4, reps: 15, kcal: 28 });
    expect((await call({ method: 'PATCH', url: `/api/exercise/entries/${entryId}`, payload: {} })).statusCode).toBe(400);
    expect((await call({ method: 'PATCH', url: `/api/exercise/entries/${entryId}`, payload: { sets: -1 } })).statusCode).toBe(400);
    expect(((await call(`/api/exercise/workouts/${workout.id}`)).json() as WorkoutDTO).kcal).toBe(343);

    // Otro usuario: ni ve, ni corrige, ni borra, ni tiene rutina ni mensajes; sin sesión, 401.
    expect((await call(`/api/exercise/workouts/${workout.id}`, other)).statusCode).toBe(404);
    expect((await call({ method: 'PATCH', url: `/api/exercise/entries/${entryId}`, payload: { sets: 9 } }, other)).statusCode).toBe(404);
    expect((await call({ method: 'DELETE', url: `/api/exercise/workouts/${workout.id}` }, other)).statusCode).toBe(404);
    expect((await call('/api/exercise/routine', other)).json()).toBeNull();
    expect(((await call('/api/exercise/day', other)).json() as ExerciseDayDTO).workouts).toEqual([]);
    expect((await messages(other)).some((m) => m.text.startsWith('Rutina de hoy'))).toBe(false);
    expect((await app.inject({ method: 'POST', url: '/api/exercise/routine/confirm' })).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/exercise/catalog' })).statusCode).toBe(401);

    // Asistente de rutinas: propone una semana sin guardar nada; respuestas imposibles → 400; sin sesión, 401.
    const answers = { goal: 'muscle', place: 'home', level: 'beginner', minutes: 20, weekdays: [1, 4] };
    const proposal = await call({ method: 'POST', url: '/api/exercise/routine/plan', payload: answers }, other);
    expect(proposal.statusCode).toBe(200);
    expect(proposal.json()).toMatchObject({ name: 'Fuerza · 2 días', week: { sessions: 2 }, days: [{ weekday: 1, title: 'Cuerpo entero' }, { weekday: 4 }] });
    expect((await call('/api/exercise/routine', other)).json()).toBeNull();
    expect((await call({ method: 'POST', url: '/api/exercise/routine/plan', payload: { ...answers, weekdays: [] } }, other)).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/exercise/routine/plan', payload: answers })).statusCode).toBe(401);

    // Borrar: deja de contar en el día.
    expect((await call({ method: 'DELETE', url: `/api/exercise/workouts/${workout.id}` })).json()).toEqual({ deleted: true });
    expect(((await call('/api/day')).json() as DayDTO).exercise.kcal).toBe(0);
    expect((await call(`/api/exercise/workouts/${workout.id}`)).statusCode).toBe(404);
    // Deshacer el borrado y volver a borrar.
    expect((await call({ method: 'POST', url: `/api/exercise/workouts/${workout.id}/restore` }, other)).statusCode).toBe(404);
    expect((await call({ method: 'POST', url: `/api/exercise/workouts/${workout.id}/restore` })).json()).toMatchObject({ id: workout.id });
    expect((await call({ method: 'DELETE', url: `/api/exercise/workouts/${workout.id}` })).statusCode).toBe(200);
  });

  it('apuntar a mano: vista previa sin guardar, sesión manual, añadir y quitar ejercicios, recientes y borrar la rutina', async () => {
    const other = cookieOf(await login(USER.email, 'nueva-clave-456'));
    const catalog = (await call('/api/exercise/catalog')).json() as ExerciseDTO[];
    const pushups = catalog.find((e) => e.name === 'Flexiones')!;
    const boxing = catalog.find((e) => e.name === 'Boxeo con saco')!;
    expect(pushups.animation).toBe('pushup');
    expect(boxing.animation).toBe('boxing');
    // Todo el catálogo tiene su animación (también el cardio y los estiramientos).
    expect(catalog.find((e) => e.name === 'Yoga')!.animation).toBe('yoga');
    expect(catalog.every((e) => e.source !== 'CATALOG' || e.animation !== null)).toBe(true);

    // Vista previa: mismas cifras que saldrían al guardar, y no guarda.
    const preview = await call({ method: 'POST', url: '/api/exercise/preview', payload: { entries: [{ exerciseId: pushups.id, sets: 3, reps: 15 }, { exerciseId: boxing.id, minutes: 60 }] } });
    expect(preview.statusCode).toBe(200);
    const p = preview.json() as ExercisePreviewDTO;
    expect(p).toMatchObject({ kcal: 335.7, weightAssumed: true, bodyWeightKg: 70, primaryMuscles: ['pecho', 'hombros', 'triceps', 'abdominales'] });
    expect(p.entries.map((e) => e.kcal)).toEqual([20.7, 315]);
    expect(p.muscles.find((m) => m.muscle === 'pecho')).toMatchObject({ sets: 3, cardioMinutes: 30, level: 3 });
    expect((await call({ method: 'POST', url: '/api/exercise/preview', payload: { entries: [{ exerciseId: 'no-existe', minutes: 5 }] } })).statusCode).toBe(404);
    expect((await call({ method: 'POST', url: '/api/exercise/preview', payload: { entries: [{ exerciseId: pushups.id, sets: 3 }] } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/exercise/preview', payload: { entries: [] } })).statusCode).toBe(401);
    const dayBefore = (await call('/api/exercise/day')).json() as ExerciseDayDTO;
    expect(dayBefore).toMatchObject({ kcal: 0, workouts: [], bodyWeight: { kg: 70, assumed: true } });
    expect(dayBefore.muscles).toHaveLength(MUSCLES.length);
    expect(dayBefore.levels).toMatchObject({ pecho: 0, hombros: 0 });
    expect(p.levels).toMatchObject({ pecho: 3, hombros: 3, gemelos: 0 });

    // Sesión manual, idempotente por clientRequestId.
    const payload = { clientRequestId: 'panel-test-api-1', entries: [{ exerciseId: pushups.id, sets: 3, reps: 15 }, { exerciseId: boxing.id, minutes: 60 }] };
    const created = await call({ method: 'POST', url: '/api/exercise/workouts', payload });
    expect(created.statusCode).toBe(200);
    const w = created.json() as WorkoutDTO;
    expect(w).toMatchObject({ source: 'MANUAL', kcal: 335.7, weightAssumed: true });
    expect(((await call({ method: 'POST', url: '/api/exercise/workouts', payload })).json() as WorkoutDTO).id).toBe(w.id);
    expect((await call({ method: 'POST', url: '/api/exercise/workouts', payload: { entries: [] } })).statusCode).toBe(400);
    expect((await call({ method: 'POST', url: '/api/exercise/workouts', payload: { date: time.addDays(time.today('Europe/Madrid'), 2), entries: payload.entries } })).statusCode).toBe(400);
    expect((await call({ method: 'POST', url: '/api/exercise/workouts', payload: { entries: [{ name: 'Inventado', estimate: { kind: 'CARDIO', met: 5 }, minutes: 5 }] } })).statusCode).toBe(400); // desde la web, solo catálogo
    const day = (await call('/api/exercise/day')).json() as ExerciseDayDTO;
    expect(day.muscles.find((m) => m.muscle === 'hombros')).toMatchObject({ sets: 1.5, cardioMinutes: 60, level: 3 });
    expect(day.levels.hombros).toBe(3);
    expect(((await call('/api/exercise/week')).json() as WeeklyExerciseDTO).levels).toMatchObject({ hombros: 2, pecho: 2, gemelos: 0 });

    // Añadir un ejercicio, cambiarle la carga y quitar entradas; lo ajeno, 404.
    const added = await call({ method: 'POST', url: `/api/exercise/workouts/${w.id}/entries`, payload: { exerciseId: pushups.id, sets: 2, reps: 10 } });
    expect((added.json() as WorkoutDTO).entries).toHaveLength(3);
    expect((await call({ method: 'POST', url: `/api/exercise/workouts/${w.id}/entries`, payload: { exerciseId: pushups.id, sets: 2, reps: 10 } }, other)).statusCode).toBe(404);
    const extraId = (added.json() as WorkoutDTO).entries[2]!.id;
    const loaded = await call({ method: 'PATCH', url: `/api/exercise/entries/${extraId}`, payload: { weightKg: 7.5 } });
    expect((loaded.json() as WorkoutDTO).entries[2]).toMatchObject({ sets: 2, reps: 10, weightKg: 7.5 });
    expect((await call({ method: 'DELETE', url: `/api/exercise/entries/${extraId}` }, other)).statusCode).toBe(404);
    const removed = (await call({ method: 'DELETE', url: `/api/exercise/entries/${extraId}` })).json() as { deleted: boolean; workout: WorkoutDTO | null };
    expect(removed).toMatchObject({ deleted: true, workout: { id: w.id, kcal: 335.7 } });
    await call({ method: 'DELETE', url: `/api/exercise/entries/${w.entries[0]!.id}` });
    const last = (await call({ method: 'DELETE', url: `/api/exercise/entries/${w.entries[1]!.id}` })).json() as { workout: WorkoutDTO | null };
    expect(last.workout).toBeNull(); // era el último: la sesión se borra
    expect(((await call('/api/exercise/day')).json() as ExerciseDayDTO).workouts).toEqual([]);

    // Recientes: de las sesiones vivas del propio usuario.
    expect((await call({ method: 'POST', url: `/api/exercise/workouts/${w.id}/restore` })).statusCode).toBe(200);
    const recent = (await call('/api/exercise/recent')).json() as RecentExerciseDTO[];
    expect(recent.find((r) => r.exercise.id === boxing.id)).toMatchObject({ last: { minutes: 60 } });
    expect((await call('/api/exercise/recent', other)).json()).toEqual([]);

    // Al tocar un músculo: sus ejercicios ordenados, lo que ya haces con su última cantidad; un músculo inventado, 400.
    const focus = (await call('/api/exercise/muscle/hombros')).json() as MuscleFocusDTO;
    expect(focus.daysSince).not.toBeNull();
    expect(focus.suggestions.find((s) => s.exercise.id === boxing.id)).toMatchObject({ reason: 'usual', last: { minutes: 60 } });
    expect(((await call('/api/exercise/muscle/hombros', other)).json() as MuscleFocusDTO)).toMatchObject({ lastDate: null, daysSince: null });
    expect((await call('/api/exercise/muscle/inventado')).statusCode).toBe(400);
    await call({ method: 'DELETE', url: `/api/exercise/workouts/${w.id}` });

    // Borrar la rutina de verdad.
    expect((await call('/api/exercise/routine')).json()).not.toBeNull();
    expect((await call({ method: 'DELETE', url: '/api/exercise/routine' }, other)).json()).toEqual({ deleted: false });
    expect((await call({ method: 'DELETE', url: '/api/exercise/routine' })).json()).toEqual({ deleted: true });
    expect((await call('/api/exercise/routine')).json()).toBeNull();
    expect(((await call('/api/exercise/day')).json() as ExerciseDayDTO).routine).toMatchObject({ routineName: null, items: [] });
  });
});

describe('calidad de la semana', () => {
  it('devuelve los contadores del usuario de la sesión y no cruza usuarios', async () => {
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: ADMIN.email } });
    const [lentils] = await catalog.searchLocal('lentejas cocidas');
    const meal = await meals.logMeal(admin.id, { name: 'Lentejas [test-api]', items: [{ foodId: lentils!.id, grams: 300 }] });
    created.push(meal.id);

    const res = await call('/api/quality/week');
    expect(res.statusCode).toBe(200);
    const q = res.json() as WeeklyQualityDTO;
    expect(q.plants.names).toContain('lenteja');
    expect(q.plants.target).toBe(30);
    expect(q.legumes.times).toBeGreaterThanOrEqual(1);
    expect(q.micros.map((m) => m.key)).toEqual(['ironMg', 'calciumMg', 'vitB12Ug', 'vitDUg', 'potassiumMg', 'magnesiumMg']);
    expect(q.micros[0]).toMatchObject({ reference: 14, coverage: expect.any(Number), atLeast: expect.any(Boolean) });

    // Una semana anterior no la incluye; el otro usuario no ve nada de esto; sin sesión, 401; fecha mal escrita, 400.
    const before = (await call(`/api/quality/week?end=${time.addDays(q.from, -1)}`)).json() as WeeklyQualityDTO;
    expect(before.plants.names).not.toContain('lenteja');
    const other = cookieOf(await login(USER.email, 'nueva-clave-456'));
    const theirs = (await call('/api/quality/week', other)).json() as WeeklyQualityDTO;
    expect(theirs.legumes.times).toBe(0);
    expect(theirs.plants.names).not.toContain('lenteja');
    expect((await app.inject({ url: '/api/quality/week' })).statusCode).toBe(401);
    expect((await call('/api/quality/week?end=ayer')).statusCode).toBe(400);
  });
});
