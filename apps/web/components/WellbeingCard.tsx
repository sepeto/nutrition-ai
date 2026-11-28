'use client';
// Tarjeta «Suplementos y sueño» de la pestaña Hoy: marcar con un toque lo que se ha tomado (creatina la primera) y
// apuntar las horas dormidas. Pinta `GET /api/wellbeing`; la constancia de 7 días y la media las calcula la API.
import { useState } from 'react';
import useSWR from 'swr';
import type { SupplementDayDTO, WellbeingDTO } from '@nutrition/shared';
import { fetcher, revalidate, send } from '@/lib/api';
import { dec } from '@/lib/format';
import { toastError } from './Toast';

const HOURS_MIN = 0;
const HOURS_MAX = 14;
const HOURS_DEFAULT = 7.5;

export function WellbeingCard({ date, isToday }: { date: string; isToday: boolean }) {
  const { data } = useSWR<WellbeingDTO>(`/api/wellbeing?date=${date}`, fetcher, { keepPreviousData: true });
  const [busy, setBusy] = useState<string | null>(null);

  const write = async (key: string, run: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(key);
    try {
      await run();
      void revalidate('wellbeing');
    } catch (e) {
      toastError(e, 'No se pudo guardar');
    } finally {
      setBusy(null);
    }
  };
  const toggle = (s: SupplementDayDTO) => write(s.supplement, () => send('PUT', `/api/wellbeing/supplements/${s.supplement}`, { taken: !s.taken, date }));
  const setHours = (hours: number | null) => write('sleep', () => send('PUT', '/api/wellbeing/sleep', { hours, date }));

  if (!data) return <div className="card flex flex-col gap-2" role="status" aria-label="Cargando suplementos y sueño"><span className="skel h-4 w-1/2" /><span className="skel h-11" /></div>;
  const hours = data.sleep.hours;
  const step = (delta: number) => setHours(Math.min(HOURS_MAX, Math.max(HOURS_MIN, (hours ?? HOURS_DEFAULT) + delta)));

  return (
    <div className="card flex flex-col gap-2.5">
      <div>
        <div className="card-title">Suplementos y sueño</div>
        <div className="card-sub !mb-0">Toca lo que {isToday ? 'has tomado hoy' : 'tomaste ese día'}. También puedes decírselo al chat.</div>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Suplementos">
        {data.supplements.map((s) => (
          <button key={s.supplement} type="button" aria-pressed={s.taken} disabled={busy === s.supplement} onClick={() => void toggle(s)}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-semibold ${s.taken ? 'border-transparent bg-accent text-accent-ink' : 'border-line bg-surface text-ink2'}`}>
            <span aria-hidden>{s.taken ? '✓' : '+'}</span>{s.label}
            {s.daysLast7 > 0 && <span className={`text-[11.5px] font-normal tabular-nums ${s.taken ? '' : 'text-muted'}`}>{s.daysLast7}/7</span>}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 border-t border-grid pt-2.5">
        <div className="min-w-0 flex-1 text-[13.5px]">
          <b>Sueño</b>
          <span className="block text-[12.5px] text-ink2">
            {hours === null ? 'Sin apuntar esta noche.' : `${dec(hours)} h esta noche.`}
            {data.sleep.avg7 !== null && data.sleep.nights7 > 1 && ` Media: ${dec(data.sleep.avg7)} h (${data.sleep.nights7} noches).`}
          </span>
        </div>
        {hours === null ? (
          <button type="button" className="btn-lg flex-none" disabled={busy === 'sleep'} onClick={() => void setHours(HOURS_DEFAULT)}>Apuntar</button>
        ) : (
          <div className="flex flex-none items-center gap-1.5">
            <button type="button" className="btn-lg !px-0 w-11" aria-label="Media hora menos" disabled={busy === 'sleep' || hours <= HOURS_MIN} onClick={() => void step(-0.5)}>−</button>
            <b className="w-[52px] text-center tabular-nums">{dec(hours)} h</b>
            <button type="button" className="btn-lg !px-0 w-11" aria-label="Media hora más" disabled={busy === 'sleep' || hours >= HOURS_MAX} onClick={() => void step(0.5)}>+</button>
            <button type="button" className="px-1 text-[12.5px] text-ink2 underline underline-offset-2" onClick={() => void setHours(null)}>Quitar</button>
          </div>
        )}
      </div>
    </div>
  );
}
