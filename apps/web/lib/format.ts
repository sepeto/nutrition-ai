// Formato de números y fechas en español.
export const int = (n: number) => Math.round(n).toLocaleString('es-ES');
export const dec = (n: number, d = 1) => n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
export const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(Math.round(minutes % 60)).padStart(2, '0')}`;
export const usd = (n: number) => `${n.toLocaleString('es-ES', { minimumFractionDigits: n < 1 ? 3 : 2, maximumFractionDigits: n < 1 ? 3 : 2 })} $`;
export const secs = (ms: number) => `${dec(ms / 1000)} s`;

const asDate = (date: string) => new Date(`${date}T12:00:00`);
export const weekdayLetter = (date: string) => ['D', 'L', 'M', 'X', 'J', 'V', 'S'][asDate(date).getDay()]!;
export const dayNumber = (date: string) => asDate(date).getDate();
export const shortDate = (date: string) => asDate(date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
export const longDate = (date: string) => asDate(date).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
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
export const FOOD_SOURCE: Record<string, string> = { CATALOG: 'Catálogo', OPEN_FOOD_FACTS: 'Open Food Facts', ESTIMATED: 'Estimado por Claude', USER: 'Dato tuyo' };

/** Tokens en formato corto: 1.234 → "1,2 k", 2.500.000 → "2,5 M". */
export const tokens = (n: number) => (n >= 1e6 ? `${dec(n / 1e6)} M` : n >= 1e3 ? `${dec(n / 1e3)} k` : int(n));
