// Cuentas y sesiones: alta de usuarios, contraseñas (scrypt de node:crypto, sin dependencias) y sesiones por cookie.
// La API solo ve tokens opacos; aquí se guardan hashes. Nada de esto sabe de HTTP: la cookie la pone `apps/api`.
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { prisma } from '@nutrition/database';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LEN = 64;

/** Duración de una sesión. Se renueva sola con el uso (ver `getSessionUser`). */
export const SESSION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export class AuthError extends Error {
  statusCode = 401;
}

export type SessionUser = { id: string; name: string; email: string | null; isAdmin: boolean; timezone: string };
const toSessionUser = (u: SessionUser): SessionUser => ({ id: u.id, name: u.name, email: u.email, isAdmin: u.isAdmin, timezone: u.timezone });

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function validatePassword(password: string): void {
  if (password.length < 8) throw new RangeError('La contraseña debe tener al menos 8 caracteres');
  if (password.length > 200) throw new RangeError('La contraseña es demasiado larga');
}

/** Formato guardado: `scrypt$N$r$p$salt$hash` (base64). Incluir los parámetros permite endurecerlos más adelante. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LEN, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [kind, n, r, p, salt, hash] = stored.split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem });
  return timingSafeEqual(actual, expected);
}

const sha256 = (token: string) => createHash('sha256').update(token).digest('hex');

// Hash fijo para comparar cuando el email no existe: así tarda lo mismo y no se puede averiguar qué emails hay.
let dummyHash: Promise<string> | undefined;

/** Comprueba email y contraseña. Devuelve el usuario o lanza `AuthError` con un mensaje que no revela cuál falló. */
export async function verifyLogin(email: string, password: string): Promise<SessionUser> {
  const user = await prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
  if (!user?.passwordHash) {
    await verifyPassword(password, await (dummyHash ??= hashPassword('contraseña-de-relleno')));
    throw new AuthError('Email o contraseña incorrectos');
  }
  if (!(await verifyPassword(password, user.passwordHash))) throw new AuthError('Email o contraseña incorrectos');
  return toSessionUser(user);
}

/** Abre una sesión y devuelve el token que irá en la cookie. Es la única vez que el token existe en claro. */
export async function createSession(userId: string, userAgent?: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY_MS);
  await prisma.session.create({ data: { tokenHash: sha256(token), userId, expiresAt, userAgent: userAgent?.slice(0, 300) } });
  return { token, expiresAt };
}

/** Usuario de una sesión válida, o null. Si queda menos de la mitad de vida, la alarga (sesión deslizante). */
export async function getSessionUser(token: string | undefined): Promise<SessionUser | null> {
  if (!token || token.length > 200) return null;
  const session = await prisma.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
  if (!session) return null;
  const now = Date.now();
  if (session.expiresAt.getTime() <= now) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  if (session.expiresAt.getTime() - now < (SESSION_DAYS / 2) * DAY_MS || now - session.lastSeenAt.getTime() > DAY_MS) {
    await prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date(), expiresAt: new Date(now + SESSION_DAYS * DAY_MS) } });
  }
  return toSessionUser(session.user);
}

export async function deleteSession(token: string | undefined): Promise<void> {
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
}

/** Cambia la contraseña comprobando la actual. Cierra el resto de sesiones del usuario (no la que hace el cambio). */
export async function changePassword(userId: string, current: string, next: string, keepToken?: string): Promise<void> {
  validatePassword(next);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.passwordHash || !(await verifyPassword(current, user.passwordHash))) throw new AuthError('La contraseña actual no es correcta');
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(next) } }),
    prisma.session.deleteMany({ where: { userId, ...(keepToken ? { tokenHash: { not: sha256(keepToken) } } : {}) } }),
  ]);
}

// ───────── Administración (la usa el script de consola `database/scripts/users.ts`) ─────────

export async function createUser(input: { email: string; name: string; password: string; isAdmin?: boolean; timezone?: string }): Promise<SessionUser> {
  const email = normalizeEmail(input.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RangeError('Email no válido');
  validatePassword(input.password);
  if (await prisma.user.findUnique({ where: { email } })) throw new RangeError(`Ya existe un usuario con el email ${email}`);
  const user = await prisma.user.create({
    data: {
      email, name: input.name.trim() || email, passwordHash: await hashPassword(input.password), isAdmin: input.isAdmin ?? false,
      ...(input.timezone ? { timezone: input.timezone } : {}),
      goals: { create: { kcal: 2200, proteinG: 150, carbsG: 230, fatG: 70 } },
    },
  });
  return toSessionUser(user);
}

/** Pone email y contraseña a un usuario existente (p. ej. el que ya había antes del login). Cierra sus sesiones. */
export async function setCredentials(userId: string, input: { email?: string; password?: string; isAdmin?: boolean }): Promise<SessionUser> {
  const data: { email?: string; passwordHash?: string; isAdmin?: boolean } = {};
  if (input.email !== undefined) data.email = normalizeEmail(input.email);
  if (input.password !== undefined) {
    validatePassword(input.password);
    data.passwordHash = await hashPassword(input.password);
  }
  if (input.isAdmin !== undefined) data.isAdmin = input.isAdmin;
  const [user] = await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data }),
    ...(data.passwordHash ? [prisma.session.deleteMany({ where: { userId } })] : []),
  ]);
  return toSessionUser(user);
}

export async function listUsers() {
  const rows = await prisma.user.findMany({ orderBy: { createdAt: 'asc' }, include: { _count: { select: { meals: true, sessions: true } } } });
  return rows.map((u) => ({ id: u.id, name: u.name, email: u.email, isAdmin: u.isAdmin, hasPassword: Boolean(u.passwordHash), meals: u._count.meals, sessions: u._count.sessions, createdAt: u.createdAt }));
}

export async function findUser(idOrEmail: string) {
  return prisma.user.findFirst({ where: { OR: [{ id: idOrEmail }, { email: normalizeEmail(idOrEmail) }] } });
}

/** Borra sesiones caducadas. Se llama al arrancar la API; no hace falta tarea programada. */
export async function purgeExpiredSessions(): Promise<number> {
  return (await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } })).count;
}
