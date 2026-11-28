// Integración de la API con el agente simulado (AGENT_MODE=mock): HTTP → harness → servicios → PostgreSQL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InjectOptions } from 'fastify';
import { prisma } from '@nutrition/database';
import { auth, mockSpeechToText } from '@nutrition/services';
import type { ChatMessageDTO, ChatStreamEvent, DayDTO, MealDTO, UsualMealDTO } from '@nutrition/shared';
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
