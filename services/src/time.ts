// Fechas en la zona horaria del usuario. Las comidas guardan localDate/localMinutes ya calculados.
// Día NUTRICIONAL: va de 7:00 a 7:00 (DAY_START_MINUTES). Lo comido de madrugada cuenta para el día
// anterior y su minuto se guarda como 1440 + minuto (01:30 → 1530), para que ordene después de la cena.
import { DAY_START_MINUTES } from '@nutrition/shared';

/** Fecha (AAAA-MM-DD) y minuto del día de un instante, vistos desde `timezone`. */
export function localParts(instant: Date, timezone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

/** Día nutricional de un instante: antes de las 7:00 es el día anterior, con minutos de 1440 en adelante. */
export function nutritionDay(instant: Date, timezone: string): { date: string; minutes: number } {
  const p = localParts(instant, timezone);
  return p.minutes < DAY_START_MINUTES ? { date: addDays(p.date, -1), minutes: p.minutes + 1440 } : p;
}

/** «Hoy» a efectos de comidas, resúmenes y peso: el día nutricional en curso. */
export const today = (timezone: string) => nutritionDay(new Date(), timezone).date;

/** HH:MM de reloj para unos minutos de día nutricional (1530 → 01:30). */
export const clock = (minutes: number) =>
  `${String(Math.floor((minutes % 1440) / 60)).padStart(2, '0')}:${String(Math.round(minutes % 60)).padStart(2, '0')}`;

/** Tipo de comida por la hora de reloj, cuando nadie lo ha dicho. */
export function mealTypeAt(minutes: number): 'BREAKFAST' | 'LUNCH' | 'SNACK' | 'DINNER' {
  const m = minutes % 1440;
  if (m >= 5 * 60 && m < 11 * 60 + 30) return 'BREAKFAST';
  if (m >= 12 * 60 + 30 && m < 16 * 60 + 30) return 'LUNCH';
  if (m >= 20 * 60 || m < 2 * 60) return 'DINNER';
  return 'SNACK';
}

/** Suma días a una fecha AAAA-MM-DD (aritmética de calendario, sin zonas). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
