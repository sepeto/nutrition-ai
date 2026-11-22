// Fechas en la zona horaria del usuario. Las comidas guardan localDate/localMinutes ya calculados.

/** Fecha (AAAA-MM-DD) y minuto del día de un instante, vistos desde `timezone`. */
export function localParts(instant: Date, timezone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

export const today = (timezone: string) => localParts(new Date(), timezone).date;

/** Suma días a una fecha AAAA-MM-DD (aritmética de calendario, sin zonas). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
