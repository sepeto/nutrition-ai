// Emisor de avisos y esquemas de entrada de salud y avisos, sin base de datos ni red: sin las tres claves VAPID no se
// envía nada, y lo que no cumple el formato (horas, suplementos, suscripciones) se rechaza antes de llegar al servicio.
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REMINDERS, LOAD_PERIODS, PushSubscriptionInputSchema, REMINDER_KINDS, ReminderSettingsSchema, SleepInputSchema,
  SUPPLEMENT_LABEL, SUPPLEMENTS, SupplementInputSchema,
} from '@nutrition/shared';
import { createPushSender, disabledPushSender } from '../src/index';

const KEYS = { VAPID_PUBLIC_KEY: 'publica', VAPID_PRIVATE_KEY: 'privada', VAPID_SUBJECT: 'mailto:alguien@example.test' };

describe('emisor de avisos', () => {
  it('sin alguna de las tres claves queda apagado y no envía', async () => {
    for (const missing of Object.keys(KEYS)) {
      const sender = createPushSender({ ...KEYS, [missing]: '  ' });
      expect(sender.enabled, missing).toBe(false);
      expect(sender.publicKey).toBeNull();
    }
    expect(createPushSender({})).toBe(disabledPushSender);
    expect(await disabledPushSender.send({ endpoint: 'https://x.test', p256dh: 'p', auth: 'a' }, { title: 't', body: 'b' })).toBe('error');
  });

  it('con las tres queda encendido y enseña solo la clave pública', () => {
    const sender = createPushSender({ ...KEYS, VAPID_PUBLIC_KEY: ' publica ' });
    expect(sender).toMatchObject({ enabled: true, publicKey: 'publica' });
    expect(JSON.stringify(sender)).not.toContain('privada');
  });

  it('un envío que falla no revienta: devuelve «error» (claves o destino no válidos)', async () => {
    const sender = createPushSender(KEYS);
    expect(await sender.send({ endpoint: 'https://push.example.test/x', p256dh: 'no-valida', auth: 'no' }, { title: 't', body: 'b' })).toBe('error');
  });
});

describe('esquemas de avisos y salud', () => {
  it('los avisos de fábrica son válidos: 12:00, 17:00, 23:00 y objetivo superado', () => {
    expect(ReminderSettingsSchema.parse(DEFAULT_REMINDERS)).toEqual({ overGoal: true, breakfast: '12:00', lunch: '17:00', dinner: '23:00' });
    expect([...REMINDER_KINDS].sort()).toEqual(['breakfast', 'dinner', 'lunch', 'overGoal']);
  });

  it('las horas son HH:MM de 24 h o nada (aviso apagado)', () => {
    const base = { overGoal: false, breakfast: null, lunch: null, dinner: null };
    expect(ReminderSettingsSchema.safeParse(base).success).toBe(true);
    expect(ReminderSettingsSchema.safeParse({ ...base, dinner: '00:30' }).success).toBe(true);
    for (const bad of ['24:00', '12:60', '7:00', '12h', '', '12:00:00']) {
      expect(ReminderSettingsSchema.safeParse({ ...base, breakfast: bad }).success, bad).toBe(false);
    }
    expect(ReminderSettingsSchema.safeParse({ ...base, overGoal: 'sí' }).success).toBe(false);
  });

  it('cada suplemento de la lista tiene nombre; la creatina va la primera', () => {
    expect(SUPPLEMENTS[0]).toBe('creatina');
    for (const s of SUPPLEMENTS) expect(SUPPLEMENT_LABEL[s], s).toBeTruthy();
  });

  it('dosis y horas de sueño dentro de lo posible', () => {
    expect(SupplementInputSchema.safeParse({ taken: true, doseG: 5 }).success).toBe(true);
    expect(SupplementInputSchema.safeParse({ taken: true, doseG: -1 }).success).toBe(false);
    expect(SupplementInputSchema.safeParse({ doseG: 5 }).success).toBe(false);
    expect(SleepInputSchema.safeParse({ hours: 7.5 }).success).toBe(true);
    expect(SleepInputSchema.safeParse({ hours: null }).success).toBe(true); // quitar el dato
    expect(SleepInputSchema.safeParse({ hours: 40 }).success).toBe(false);
    expect(SleepInputSchema.safeParse({ hours: 7, date: '28/11/2026' }).success).toBe(false);
  });

  it('una suscripción necesita una dirección https y sus dos claves', () => {
    const ok = { endpoint: 'https://push.example.test/abc', keys: { p256dh: 'p'.repeat(40), auth: 'a'.repeat(20) } };
    expect(PushSubscriptionInputSchema.safeParse(ok).success).toBe(true);
    expect(PushSubscriptionInputSchema.safeParse({ ...ok, endpoint: 'no-es-una-url' }).success).toBe(false);
    expect(PushSubscriptionInputSchema.safeParse({ endpoint: ok.endpoint }).success).toBe(false);
    expect(PushSubscriptionInputSchema.safeParse({ ...ok, keys: { p256dh: '', auth: '' } }).success).toBe(false);
  });

  it('los periodos de carga son los cuatro acordados', () => {
    expect([...LOAD_PERIODS]).toEqual(['7d', 'week', '30d', 'month']);
  });
});
