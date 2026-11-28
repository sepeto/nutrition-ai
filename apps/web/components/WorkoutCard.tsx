'use client';
// Tarjeta de una sesión de ejercicio. Es LA MISMA en el chat (artefacto `workout`) y en la pestaña Ejercicio:
// sus entradas (minutos o series × repeticiones, carga, kcal), corrección en línea y borrado.
// Las kcal las recalcula la API al corregir; aquí solo se pinta lo que devuelve.
import { useState } from 'react';
import useSWR from 'swr';
import type { WorkoutDTO, WorkoutEntryDTO } from '@nutrition/shared';
import { fetcher, send } from '@/lib/api';
import { amountText, stepAmount, workoutTitle, WORKOUT_SOURCE } from '@/lib/exerciseLogic';
import { clock, int } from '@/lib/format';

type Field = 'minutes' | 'sets' | 'reps';
const FIELD_LABEL: Record<Field, string> = { minutes: 'Minutos', sets: 'Series', reps: 'Repeticiones' };
const stepBtn = 'h-[30px] w-[30px] flex-none rounded-full border border-line bg-surface2 font-bold leading-none';

function Stepper({ field, value, onChange }: { field: Field; value: number; onChange: (v: number) => void }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="text-[12px] text-muted">{FIELD_LABEL[field]}</span>
      <button type="button" className={stepBtn} disabled={value <= 1} onClick={() => onChange(stepAmount(field, value, -1))} aria-label={`Menos ${FIELD_LABEL[field].toLowerCase()}`}>−</button>
      <b className="min-w-[22px] text-center tabular-nums">{value}</b>
      <button type="button" className={stepBtn} onClick={() => onChange(stepAmount(field, value, 1))} aria-label={`Más ${FIELD_LABEL[field].toLowerCase()}`}>+</button>
    </span>
  );
}

function EntryRow({ entry, editing, onPatch }: { entry: WorkoutEntryDTO; editing: boolean; onPatch: (body: Partial<Record<Field, number>>) => void }) {
  return (
    <div className="border-b border-grid py-2 last:border-b-0">
      <div className="flex items-baseline gap-2">
        <div className="min-w-0 flex-1">
          <span>{entry.exercise.name}</span>
          {entry.exercise.source === 'ESTIMATED' && (
            <span className="chip ml-1.5 !border !border-dashed !border-line !bg-transparent !py-0 !text-[11px] italic" title="Ejercicio fuera del catálogo: intensidad y músculos estimados por Claude">estimado</span>
          )}
        </div>
        <b className="whitespace-nowrap tabular-nums">{amountText(entry, entry.exercise)}</b>
        <div className="w-[62px] flex-none text-right text-[13px] tabular-nums text-ink2">{int(entry.kcal)} kcal</div>
      </div>
      {editing && (
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5">
          {entry.minutes != null && <Stepper field="minutes" value={entry.minutes} onChange={(minutes) => onPatch({ minutes })} />}
          {entry.sets != null && <Stepper field="sets" value={entry.sets} onChange={(sets) => onPatch({ sets })} />}
          {entry.reps != null && <Stepper field="reps" value={entry.reps} onChange={(reps) => onPatch({ reps })} />}
        </div>
      )}
    </div>
  );
}

export function WorkoutCard({ workout, defaultOpen = false }: { workout: WorkoutDTO; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  // Las escrituras no tocan el estado local: el backend anuncia el cambio y SWR recarga la tarjeta en todas partes.
  const run = (p: Promise<unknown>) => p.then(() => setError('')).catch((e: Error) => setError(e.message));
  const n = workout.entries.length;
  const allCardio = n > 0 && workout.entries.every((e) => e.exercise.kind === 'CARDIO');

  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface">
      <button className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div className="grid h-[42px] w-[42px] flex-none place-items-center rounded-xl bg-surface2 text-[22px]" aria-hidden>{allCardio ? '🏃' : '🏋️'}</div>
        <div className="min-w-0">
          <div className="truncate font-semibold">{workoutTitle(workout)}</div>
          <div className="truncate text-[12.5px] text-muted">{clock(workout.performedAt)} · {n} {n === 1 ? 'ejercicio' : 'ejercicios'} · {WORKOUT_SOURCE[workout.source]}</div>
        </div>
        <div className="ml-auto whitespace-nowrap text-right font-bold">
          {int(workout.kcal)} kcal
          <div className="text-[11.5px] font-medium text-muted">{open ? '▲ ocultar' : '▼ detalle'}</div>
        </div>
      </button>
      {open && (
        <div className="border-t border-line px-3 pb-2.5 pt-1">
          {workout.entries.map((entry) => (
            <EntryRow key={entry.id} entry={entry} editing={editing} onPatch={(body) => run(send('PATCH', `/api/exercise/entries/${entry.id}`, body))} />
          ))}
          {workout.note && <p className="pt-2 text-[12.5px] text-ink2">{workout.note}</p>}
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <span className="chip !text-good">✓ Registrada</span>
            {workout.weightAssumed && <span className="chip" title="No hay peso anotado: las kcal se han calculado con 70 kg. Anota tu peso en Hoy para afinarlas.">Calculado con 70 kg</span>}
            <span className="flex-1" />
            <button className={`btn ${editing ? 'btn-primary' : ''}`} onClick={() => setEditing(!editing)}>{editing ? 'Hecho' : 'Corregir'}</button>
            <button className="btn" onClick={() => confirm('¿Eliminar esta sesión de ejercicio?') && run(send('DELETE', `/api/exercise/workouts/${workout.id}`))}>Eliminar</button>
          </div>
          {error && <p className="pt-1.5 text-[12.5px] text-crit">{error}</p>}
        </div>
      )}
    </div>
  );
}

/** Como `fetcher`, pero un 404 no es un error: devuelve null (sesión eliminada). */
async function workoutFetcher(url: string): Promise<WorkoutDTO | null> {
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (res.ok) return (await res.json()) as WorkoutDTO;
  return fetcher(url) as Promise<WorkoutDTO>; // 401 y demás: el camino común (redirige al login, mensaje de error)
}

/** Sesiones que la API ya dijo que no existen: no se vuelven a pedir mientras la página siga abierta. */
const gone = new Set<string>();
const Note = ({ text }: { text: string }) => <div className="rounded-2xl border border-line bg-surface px-3 py-1.5 text-[12.5px] italic text-muted">{text}</div>;

/** Tarjeta a partir de un id (artefacto del chat). Si la sesión se eliminó, lo dice y no la vuelve a pedir. */
export function WorkoutCardById({ id }: { id: string }) {
  const [isGone, setGone] = useState(() => gone.has(id));
  const { data, error } = useSWR<WorkoutDTO | null>(isGone ? null : `/api/exercise/workouts/${id}`, workoutFetcher, {
    shouldRetryOnError: false,
    onSuccess: (d) => { if (d === null) { gone.add(id); setGone(true); } },
  });
  if (isGone || data === null) return <Note text="Sesión de ejercicio eliminada" />;
  if (error) return <Note text="No se pudo cargar la sesión de ejercicio." />;
  if (!data) return <div className="h-[64px] animate-pulse rounded-2xl bg-surface2" />;
  return <WorkoutCard workout={data} defaultOpen />;
}
