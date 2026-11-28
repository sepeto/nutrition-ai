// Avisos automáticos: te has pasado del objetivo de kcal del día, o a la hora marcada no hay desayuno, comida o cena
// apuntados. `dueReminders` decide (puro, sin base de datos); `runReminders` lo aplica a quien tiene avisos activados.
// Como mucho un aviso de cada tipo por persona y día nutricional (`ReminderSent`). Sin LLM.
import { prisma } from '@nutrition/database';
import { DAY_START_MINUTES, type ReminderKind, type ReminderSettings } from '@nutrition/shared';
import { getReminders, sendToUser, type PushPayload, type PushSender } from './push';
import { getDay } from './summaries';
import { nutritionDay } from './time';

/** Un aviso de comida solo sale en las 3 h siguientes a su hora: si el servidor estuvo parado, no llega a deshora. */
export const REMINDER_WINDOW_MINUTES = 180;
/** A partir de qué hora de reloj algo comido cuenta como comida (12:00) y como cena (19:00), aunque no lleve ese tipo. */
const LUNCH_FROM = 12 * 60;
const DINNER_FROM = 19 * 60;

/** «HH:MM» → minuto del día NUTRICIONAL (de 7:00 a 7:00): las 01:30 son 1530. */
export function toNutritionMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  const minutes = h * 60 + m;
  return minutes < DAY_START_MINUTES ? minutes + 1440 : minutes;
}

export interface ReminderInput {
  settings: ReminderSettings;
  /** Minuto actual del día nutricional. */
  nowMinutes: number;
  meals: { type: string; localMinutes: number }[];
  eatenKcal: number;
  goalKcal: number;
  /** Avisos ya enviados hoy. */
  sent: ReadonlySet<string>;
}

/** ¿Falta esa comida a la hora `deadline`? Cuenta la que lleva ese tipo o cualquier cosa comida en su franja. */
export function mealMissing(kind: 'breakfast' | 'lunch' | 'dinner', meals: { type: string; localMinutes: number }[], deadline: number): boolean {
  const before = meals.filter((m) => m.localMinutes <= deadline);
  if (kind === 'breakfast') return !before.some((m) => m.type === 'BREAKFAST' || m.localMinutes < Math.min(deadline, LUNCH_FROM));
  if (kind === 'lunch') return !before.some((m) => m.type === 'LUNCH' || m.localMinutes >= LUNCH_FROM);
  return !before.some((m) => m.type === 'DINNER' || m.localMinutes >= DINNER_FROM);
}

/** Qué avisos tocan ahora (cálculo puro). */
export function dueReminders(i: ReminderInput): ReminderKind[] {
  const due: ReminderKind[] = [];
  if (i.settings.overGoal && !i.sent.has('overGoal') && i.meals.length > 0 && Math.round(i.eatenKcal) > i.goalKcal) due.push('overGoal');
  for (const kind of ['breakfast', 'lunch', 'dinner'] as const) {
    const at = i.settings[kind];
    if (!at || i.sent.has(kind)) continue;
    const deadline = toNutritionMinutes(at);
    if (i.nowMinutes < deadline || i.nowMinutes >= deadline + REMINDER_WINDOW_MINUTES) continue;
    if (mealMissing(kind, i.meals, i.nowMinutes)) due.push(kind);
  }
  return due;
}

const MEAL_WORD = { breakfast: 'el desayuno', lunch: 'la comida', dinner: 'la cena' } as const;

export function reminderPayload(kind: ReminderKind, ctx: { eatenKcal: number; goalKcal: number }): PushPayload {
  if (kind === 'overGoal') {
    const over = Math.round(ctx.eatenKcal - ctx.goalKcal);
    return { title: 'Has pasado tu objetivo de hoy', body: `Llevas ${Math.round(ctx.eatenKcal)} kcal: ${over} por encima de las ${ctx.goalKcal} de hoy.`, url: '/#dashboard', tag: 'overGoal' };
  }
  return { title: `¿Y ${MEAL_WORD[kind]}?`, body: `No hay nada apuntado todavía. Una foto o una frase y listo.`, url: '/#chat', tag: kind };
}

/**
 * Una pasada: para cada persona con algún dispositivo suscrito, mira qué avisos tocan y los envía. Marca el aviso como
 * enviado ANTES de mandarlo (clave única por persona, día y tipo): dos pasadas a la vez no lo duplican.
 * `onlyUserIds` limita la pasada a esas personas (los tests no deben gastar los avisos de usuarios reales).
 */
export async function runReminders(sender: PushSender, now = new Date(), onlyUserIds?: string[]): Promise<{ users: number; sent: number }> {
  if (!sender.enabled) return { users: 0, sent: 0 };
  const users = await prisma.user.findMany({ where: { pushSubs: { some: {} }, ...(onlyUserIds ? { id: { in: onlyUserIds } } : {}) }, select: { id: true, timezone: true } });
  let sent = 0;
  for (const u of users) {
    const { date, minutes } = nutritionDay(now, u.timezone);
    const [settings, day, already] = await Promise.all([getReminders(u.id), getDay(u.id, date), prisma.reminderSent.findMany({ where: { userId: u.id, localDate: date }, select: { kind: true } })]);
    const ctx = { eatenKcal: day.totals.kcal, goalKcal: day.goalAdjusted.kcal };
    const due = dueReminders({ settings, nowMinutes: minutes, meals: day.meals, ...ctx, sent: new Set(already.map((r) => r.kind)) });
    for (const kind of due) {
      const claimed = await prisma.reminderSent.createMany({ data: [{ userId: u.id, localDate: date, kind }], skipDuplicates: true });
      if (!claimed.count) continue;
      sent += (await sendToUser(u.id, reminderPayload(kind, ctx), sender)) > 0 ? 1 : 0;
    }
  }
  return { users: users.length, sent };
}
