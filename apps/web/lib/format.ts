// Formato de números y fechas en español.
import { DAY_START_MINUTES } from '@nutrition/shared';

export const int = (n: number) => Math.round(n).toLocaleString('es-ES');
export const dec = (n: number, d = 1) => n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
/** Hora de reloj de unos minutos del día nutricional: lo de madrugada vale 1440 + min y se muestra con `% 1440`. */
export const hhmm = (minutes: number) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
/** Etiqueta corta de hora para ejes: 1500 → "1h" (del día siguiente). */
export const hourLabel = (minutes: number) => `${Math.floor(minutes / 60) % 24}h`;
export const usd = (n: number) => `${n.toLocaleString('es-ES', { minimumFractionDigits: n < 1 ? 3 : 2, maximumFractionDigits: n < 1 ? 3 : 2 })} $`;
export const secs = (ms: number) => `${dec(ms / 1000)} s`;

const asDate = (date: string) => new Date(`${date}T12:00:00`);
export const weekdayLetter = (date: string) => ['D', 'L', 'M', 'X', 'J', 'V', 'S'][asDate(date).getDay()]!;
export const dayNumber = (date: string) => asDate(date).getDate();
export const shortDate = (date: string) => asDate(date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
export const longDate = (date: string) => asDate(date).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
/**
 * Minutos actuales en la zona del usuario, en la escala del día nutricional (antes de las 7:00 → 1440 + min).
 * Si la zona no es válida, la del navegador.
 */
export function nowMinutesIn(timezone: string | undefined, dayStart = DAY_START_MINUTES, now = new Date()): number {
  let h = now.getHours();
  let m = now.getMinutes();
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
    h = Number(parts.find((p) => p.type === 'hour')?.value ?? h) % 24;
    m = Number(parts.find((p) => p.type === 'minute')?.value ?? m);
  } catch { /* zona desconocida: hora del navegador */ }
  const minutes = h * 60 + m;
  return minutes < dayStart ? minutes + 1440 : minutes;
}
export const clock = (iso: string | number) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const MEAL_TYPE: Record<string, { label: string; emoji: string }> = {
  BREAKFAST: { label: 'Desayuno', emoji: '🥣' },
  LUNCH: { label: 'Comida', emoji: '🍽️' },
  SNACK: { label: 'Snack', emoji: '🍎' },
  DINNER: { label: 'Cena', emoji: '🌙' },
  OTHER: { label: 'Otro', emoji: '🍴' },
};
export const FOOD_SOURCE: Record<string, string> = { CATALOG: 'Catálogo', OPEN_FOOD_FACTS: 'Open Food Facts', ESTIMATED: 'Estimado por Claude', USER: 'Dato tuyo', RESEARCHED: 'Media de fuentes web' };

/** Tokens en formato corto: 1.234 → "1,2 k", 2.500.000 → "2,5 M". */
export const tokens = (n: number) => (n >= 1e6 ? `${dec(n / 1e6)} M` : n >= 1e3 ? `${dec(n / 1e3)} k` : int(n));
