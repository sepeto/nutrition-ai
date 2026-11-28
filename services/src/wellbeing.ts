// Suplementos y sueño: marcar la toma de un suplemento de la lista cerrada (una por día), apuntar las horas dormidas
// y leer el día con su constancia de 7 días. Son hábitos, no comida: no tocan macros ni kcal.
import { prisma } from '@nutrition/database';
import { SUPPLEMENT_LABEL, SUPPLEMENTS, type SupplementId, type WellbeingDTO } from '@nutrition/shared';
import { emitChange } from './events';
import { addDays, today } from './time';

const r1 = (n: number) => Math.round(n * 10) / 10;
const isSupplement = (id: string): id is SupplementId => (SUPPLEMENTS as readonly string[]).includes(id);

/** Hoy si no se da fecha; nunca un día futuro ni de hace más de 30 días. */
async function resolveDate(userId: string, date?: string): Promise<string> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const now = today(user.timezone);
  if (!date) return now;
  if (date > now) throw new RangeError('No se puede apuntar en un día futuro');
  if (date < addDays(now, -30)) throw new RangeError('Solo se puede apuntar en los últimos 30 días');
  return date;
}

/** Marca (o desmarca) la toma de un suplemento en un día. Repetir la llamada no duplica: hay una fila por día. */
export async function setSupplement(userId: string, supplement: string, input: { taken: boolean; doseG?: number | null; date?: string }): Promise<WellbeingDTO> {
  if (!isSupplement(supplement)) throw new RangeError(`Suplemento desconocido. Los que se pueden marcar: ${SUPPLEMENTS.map((s) => SUPPLEMENT_LABEL[s]).join(', ')}.`);
  if (input.doseG != null && !(input.doseG > 0 && input.doseG <= 100)) throw new RangeError('Dosis fuera de rango (hasta 100 g)');
  const localDate = await resolveDate(userId, input.date);
  const where = { userId_localDate_supplement: { userId, localDate, supplement } };
  if (input.taken) await prisma.supplementLog.upsert({ where, update: input.doseG === undefined ? {} : { doseG: input.doseG }, create: { userId, localDate, supplement, doseG: input.doseG ?? null } });
  else await prisma.supplementLog.deleteMany({ where: { userId, localDate, supplement } });
  emitChange('wellbeing');
  return getWellbeing(userId, localDate);
}

/** Apunta las horas dormidas la noche que acaba ese día (`null` la borra). */
export async function setSleep(userId: string, hours: number | null, date?: string): Promise<WellbeingDTO> {
  if (hours !== null && !(hours >= 0 && hours <= 24)) throw new RangeError('Horas de sueño fuera de rango (0-24)');
  const localDate = await resolveDate(userId, date);
  if (hours === null) await prisma.sleepLog.deleteMany({ where: { userId, localDate } });
  else await prisma.sleepLog.upsert({ where: { userId_localDate: { userId, localDate } }, update: { hours }, create: { userId, localDate, hours } });
  emitChange('wellbeing');
  return getWellbeing(userId, localDate);
}

/** Días con toma de un suplemento y noches apuntadas entre dos fechas (incluidas). */
export async function wellbeingRange(userId: string, from: string, to: string): Promise<{ supplementDays: Record<string, number>; sleep: { avgHours: number | null; nights: number } }> {
  const [supplements, sleeps] = await Promise.all([
    prisma.supplementLog.findMany({ where: { userId, localDate: { gte: from, lte: to } }, select: { supplement: true } }),
    prisma.sleepLog.findMany({ where: { userId, localDate: { gte: from, lte: to } }, select: { hours: true } }),
  ]);
  const supplementDays: Record<string, number> = {};
  for (const s of supplements) supplementDays[s.supplement] = (supplementDays[s.supplement] ?? 0) + 1;
  return { supplementDays, sleep: { avgHours: sleeps.length ? r1(sleeps.reduce((a, s) => a + s.hours, 0) / sleeps.length) : null, nights: sleeps.length } };
}

/** Suplementos y sueño de un día, con la constancia de los 7 días que acaban en él. */
export async function getWellbeing(userId: string, date: string): Promise<WellbeingDTO> {
  const [todayRows, sleepToday, week] = await Promise.all([
    prisma.supplementLog.findMany({ where: { userId, localDate: date } }),
    prisma.sleepLog.findUnique({ where: { userId_localDate: { userId, localDate: date } } }),
    wellbeingRange(userId, addDays(date, -6), date),
  ]);
  const byId = new Map(todayRows.map((r) => [r.supplement, r]));
  return {
    date,
    supplements: SUPPLEMENTS.map((s) => ({ supplement: s, label: SUPPLEMENT_LABEL[s], taken: byId.has(s), doseG: byId.get(s)?.doseG ?? null, daysLast7: week.supplementDays[s] ?? 0 })),
    sleep: { hours: sleepToday?.hours ?? null, avg7: week.sleep.avgHours, nights7: week.sleep.nights },
  };
}
