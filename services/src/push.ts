// Avisos al móvil (Web Push, el estándar de los navegadores). `PushSender` es la interfaz; el envío real usa las claves
// VAPID del entorno (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT). Sin claves, los avisos quedan apagados y la
// web no los ofrece. Aquí también se guardan los dispositivos suscritos de cada persona.
import { prisma } from '@nutrition/database';
import { DEFAULT_REMINDERS, PushSubscriptionInputSchema, ReminderSettingsSchema, type PushStateDTO, type ReminderSettings } from '@nutrition/shared';
import type { z } from 'zod';

export interface PushPayload {
  title: string;
  body: string;
  /** Dónde abre la app al tocar el aviso (p. ej. `/#chat`). */
  url?: string;
  /** Avisos con la misma etiqueta se sustituyen en vez de apilarse. */
  tag?: string;
}
export interface PushTarget { endpoint: string; p256dh: string; auth: string }
export interface PushSender {
  enabled: boolean;
  publicKey: string | null;
  /** 'gone' = ese dispositivo ya no existe (hay que borrar la suscripción). */
  send(target: PushTarget, payload: PushPayload): Promise<'ok' | 'gone' | 'error'>;
}

/** Emisor apagado: no hay claves. */
export const disabledPushSender: PushSender = { enabled: false, publicKey: null, send: async () => 'error' };

/** Emisor según el entorno. Con las tres variables VAPID, Web Push real; si falta alguna, apagado. */
export function createPushSender(env: NodeJS.ProcessEnv = process.env): PushSender {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return disabledPushSender;
  return {
    enabled: true, publicKey,
    async send(target, payload) {
      const { sendNotification } = await import('web-push');
      try {
        await sendNotification(
          { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } }, JSON.stringify(payload),
          { vapidDetails: { subject, publicKey, privateKey }, TTL: 3600 },
        );
        return 'ok';
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        return status === 404 || status === 410 ? 'gone' : 'error';
      }
    },
  };
}

/** Guarda (o reasigna a esta persona) la suscripción de un dispositivo. */
export async function subscribe(userId: string, raw: z.input<typeof PushSubscriptionInputSchema>, userAgent?: string): Promise<void> {
  const s = PushSubscriptionInputSchema.parse(raw);
  const data = { userId, p256dh: s.keys.p256dh, auth: s.keys.auth, userAgent: userAgent?.slice(0, 200) ?? null };
  await prisma.pushSubscription.upsert({ where: { endpoint: s.endpoint }, update: data, create: { endpoint: s.endpoint, ...data } });
}

export async function unsubscribe(userId: string, endpoint: string): Promise<void> {
  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
}

/** Configuración de avisos guardada, o la de fábrica si no hay (o si lo guardado ya no encaja con el esquema). */
export async function getReminders(userId: string): Promise<ReminderSettings> {
  const p = await prisma.userProfile.findUnique({ where: { userId }, select: { reminders: true } });
  const parsed = ReminderSettingsSchema.safeParse(p?.reminders);
  return parsed.success ? parsed.data : DEFAULT_REMINDERS;
}

export async function setReminders(userId: string, raw: ReminderSettings): Promise<ReminderSettings> {
  const reminders = ReminderSettingsSchema.parse(raw);
  await prisma.userProfile.upsert({ where: { userId }, update: { reminders }, create: { userId, reminders } });
  return reminders;
}

export async function pushState(userId: string, sender: PushSender): Promise<PushStateDTO> {
  const [devices, reminders] = await Promise.all([prisma.pushSubscription.count({ where: { userId } }), getReminders(userId)]);
  return { enabled: sender.enabled, publicKey: sender.publicKey, devices, reminders };
}

/** Envía un aviso a todos los dispositivos de una persona y borra los que ya no existen. Devuelve a cuántos llegó. */
export async function sendToUser(userId: string, payload: PushPayload, sender: PushSender): Promise<number> {
  if (!sender.enabled) return 0;
  const targets = await prisma.pushSubscription.findMany({ where: { userId } });
  let delivered = 0;
  for (const t of targets) {
    const result = await sender.send(t, payload);
    if (result === 'ok') delivered += 1;
    else if (result === 'gone') await prisma.pushSubscription.deleteMany({ where: { id: t.id } });
  }
  return delivered;
}
