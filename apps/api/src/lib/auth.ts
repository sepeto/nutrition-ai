// Autenticación HTTP: cookie de sesión, candado sobre todo /api/* y rutas de entrar, salir y cambiar contraseña.
// La lógica (hashes, sesiones) está en `services/auth.ts`; aquí solo cookies, códigos HTTP y un freno a la fuerza bruta.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { auth, AuthError, type SessionUser } from '@nutrition/services';

export const SESSION_COOKIE = 'nai_session';

declare module 'fastify' {
  interface FastifyRequest {
    /** Usuario de la sesión. Siempre presente en rutas protegidas (el candado corta antes si no hay). */
    user: SessionUser;
  }
}

/** Rutas a las que se entra sin sesión. */
const PUBLIC = new Set(['/api/health', '/api/auth/login']);
/** Prefijos solo para administradores: configuración, gasto y observabilidad de toda la app. */
const ADMIN = ['/api/settings', '/api/efficacy', '/api/evaluations', '/api/usage', '/api/runs', '/api/turns', '/api/harness', '/api/logs'];

export function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

function sessionCookie(token: string, maxAgeSec: number): string {
  // Secure solo con HTTPS (producción). En la wifi de casa por http el navegador rechazaría una cookie Secure.
  const secure = process.env.COOKIE_SECURE === 'true' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}

// ── Freno a la fuerza bruta: 10 intentos fallidos por IP cada 15 min. En memoria: basta para un solo proceso. ──
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 10;
const fails = new Map<string, { count: number; since: number }>();

function tooManyAttempts(ip: string): boolean {
  const f = fails.get(ip);
  if (!f) return false;
  if (Date.now() - f.since > WINDOW_MS) {
    fails.delete(ip);
    return false;
  }
  return f.count >= MAX_FAILS;
}
function recordFail(ip: string) {
  const f = fails.get(ip);
  if (!f || Date.now() - f.since > WINDOW_MS) fails.set(ip, { count: 1, since: Date.now() });
  else f.count++;
}
/** Solo para tests. */
export const resetLoginThrottle = () => fails.clear();

const token = (req: FastifyRequest) => readCookie(req.headers.cookie, SESSION_COOKIE);

/** Registra el candado y las rutas de sesión. Se llama en la raíz de la app, antes de registrar el resto de rutas. */
export async function setupAuth(app: FastifyInstance) {
  app.decorateRequest('user', null as unknown as SessionUser);

  app.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
    const url = req.url.split('?')[0]!;
    if (!url.startsWith('/api/') || PUBLIC.has(url)) return;
    const user = await auth.getSessionUser(token(req));
    if (!user) return reply.code(401).send({ error: 'Sesión no iniciada o caducada' });
    if (ADMIN.some((p) => url === p || url.startsWith(`${p}/`) || url.startsWith(`${p}?`)) && !user.isAdmin) {
      return reply.code(403).send({ error: 'Solo para administradores' });
    }
    req.user = user;
    req.log = req.log.child({ user: user.name });
  });

  app.post('/api/auth/login', async (req, reply) => {
    const ip = req.ip;
    if (tooManyAttempts(ip)) return reply.code(429).send({ error: 'Demasiados intentos. Espera unos minutos.' });
    const { email, password } = z.object({ email: z.string().min(3).max(200), password: z.string().min(1).max(200) }).parse(req.body);
    try {
      const user = await auth.verifyLogin(email, password);
      const session = await auth.createSession(user.id, req.headers['user-agent']);
      fails.delete(ip);
      req.log.info({ userId: user.id }, 'sesión iniciada');
      return reply.header('set-cookie', sessionCookie(session.token, auth.SESSION_DAYS * 24 * 3600)).send({ user });
    } catch (e) {
      if (e instanceof AuthError) {
        recordFail(ip);
        req.log.warn({ ip }, 'login fallido');
        return reply.code(401).send({ error: e.message });
      }
      throw e;
    }
  });

  app.post('/api/auth/logout', async (req, reply) => {
    await auth.deleteSession(token(req));
    return reply.header('set-cookie', sessionCookie('', 0)).send({ ok: true });
  });

  app.get('/api/auth/me', async (req) => ({ user: req.user }));

  app.post('/api/auth/password', async (req, reply) => {
    const { current, next } = z.object({ current: z.string().min(1).max(200), next: z.string().min(1).max(200) }).parse(req.body);
    try {
      await auth.changePassword(req.user.id, current, next, token(req));
    } catch (e) {
      // 400 y no 401: la sesión sigue siendo válida, lo que falla es la contraseña actual.
      if (e instanceof AuthError) return reply.code(400).send({ error: e.message });
      throw e;
    }
    req.log.info({ userId: req.user.id }, 'contraseña cambiada');
    return { ok: true };
  });
}
