'use client';
// Tarjeta de una sesión de ejercicio. Es LA MISMA en el chat (artefacto `workout`) y en la pestaña Ejercicio:
// sus entradas (minutos o series × repeticiones, carga, kcal), corregir en línea con los controles grandes, quitar un
// ejercicio y añadir otro (panel «Añadir ejercicio»). «Eliminar sesión» va aparte, al final del detalle y discreto,
// lejos de «Corregir». Nada pide confirmación: se hace al momento y un aviso deja deshacerlo durante 10 s.
// Las kcal las recalcula la API; aquí solo se pinta lo que devuelve.
import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import type { ExerciseAmount, ExerciseDTO, WorkoutDTO, WorkoutEntryDTO } from '@nutrition/shared';
import { fetcher, sendExercise } from '@/lib/api';
import { amountText, correctedAmount, entryPatch, sessionKind, toEntryInput, workoutTitle, WORKOUT_SOURCE } from '@/lib/exerciseLogic';
import { clock, int } from '@/lib/format';
import { AddExerciseSheet } from './AddExerciseSheet';
import { AmountControls } from './AmountControls';
import { ExerciseInfoSheet, InfoIcon, hasMove } from './ExerciseInfo';
import { toast, toastError } from './Toast';

const amountOf = (e: ExerciseAmount): ExerciseAmount => ({ minutes: e.minutes, sets: e.sets, reps: e.reps, weightKg: e.weightKg });
const PATCH_DELAY_MS = 350;
/** Tiempo para arrepentirse de un borrado. */
const UNDO_MS = 10_000;

/** Icono propio de la sesión, de trazo, según su tipo: cardio (pulso), fuerza (mancuerna) o mixto (las dos cosas). */
export function SessionIcon({ kind }: { kind: 'cardio' | 'strength' | 'mixed' }) {
  return (
    <span className="grid h-[42px] w-[42px] flex-none place-items-center rounded-xl bg-surface2 text-ink" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {kind === 'strength' && <path d="M3.5 9.5v5M6.5 7.5v9M17.5 7.5v9M20.5 9.5v5M6.5 12h11" />}
        {kind === 'cardio' && <path d="M2.5 12.5h4l2-5 3.5 9.5 2.5-6.5 1.5 2h5.5" />}
        {kind === 'mixed' && <><path d="M4 5.5v4M6.8 4v7M17.2 4v7M20 5.5v4M6.8 7.5h10.4" /><path d="M3 17.5h4.5l1.5-3 3 6 2-4.5 1.2 1.5H21" /></>}
      </svg>
    </span>
  );
}

function EntryRow({ entry, editing, onInfo, onRemove }: { entry: WorkoutEntryDTO; editing: boolean; onInfo: (e: ExerciseDTO) => void; onRemove: () => void }) {
  // Borrador local SOLO mientras se toca: agrupa varios toques seguidos en una petición. Las kcal siguen viniendo del servidor.
  const [draft, setDraft] = useState<ExerciseAmount | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (raw: ExerciseAmount) => {
    // Una entrada de fuerza guardada en minutos pasa a series × repeticiones al tocar cualquiera de las dos.
    const next = correctedAmount(entry.exercise, draft ?? amountOf(entry), raw);
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      sendExercise('PATCH', `/api/exercise/entries/${entry.id}`, entryPatch(next)).catch((e: unknown) => toastError(e, 'No se pudo corregir')).finally(() => setDraft(null));
    }, PATCH_DELAY_MS);
  };
  const shown = draft ?? amountOf(entry);
  return (
    <div className="border-b border-grid py-1 last:border-b-0">
      <div className="flex items-center gap-2">
        <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => onInfo(entry.exercise)}
          aria-label={`${entry.exercise.name}: ${hasMove(entry.exercise) ? 'cómo se hace' : 'qué trabaja'}`}>
          <span className="min-w-0 truncate">{entry.exercise.name}</span>
          <InfoIcon animated={hasMove(entry.exercise)} size={26} />
          {entry.exercise.source === 'ESTIMATED' && (
            <span className="chip flex-none !border !border-dashed !border-line !bg-transparent !py-0 !text-[11px] italic" title="Ejercicio fuera del catálogo: intensidad y músculos estimados por Claude">estimado</span>
          )}
        </button>
        <b className="whitespace-nowrap tabular-nums">{amountText(shown, entry.exercise)}</b>
        <div className={`w-[62px] flex-none text-right text-[13px] tabular-nums text-ink2 transition-opacity ${draft ? 'opacity-50' : ''}`}>{int(entry.kcal)} kcal</div>
      </div>
      {editing && (
        <div className="mb-2 mt-1 rounded-2xl bg-surface2 p-3">
          <AmountControls exercise={entry.exercise} value={shown} onChange={change} presets={false} help={false} />
          <button type="button" className="btn-lg mt-3 w-full !text-crit" onClick={onRemove}>Quitar {entry.exercise.name}</button>
        </div>
      )}
    </div>
  );
}

export function WorkoutCard({ workout, defaultOpen = false }: { workout: WorkoutDTO; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [info, setInfo] = useState<ExerciseDTO | null>(null);
  // Ejercicios ya añadidos en este intento de «Añadir a la sesión»: si uno falla a mitad, reintentar no repite los anteriores.
  const sent = useRef(new Set<number>());
  const n = workout.entries.length;
  const base = `/api/exercise/workouts/${workout.id}`;

  // Las escrituras no tocan el estado local: el backend anuncia el cambio y SWR recarga la tarjeta en todas partes.
  const removeWorkout = async () => {
    try {
      await sendExercise('DELETE', base);
      toast('Sesión eliminada.', { ms: UNDO_MS, action: { label: 'Deshacer', run: () => sendExercise('POST', `${base}/restore`) } });
    } catch (e) {
      toastError(e, 'No se pudo eliminar la sesión');
    }
  };
  const removeEntry = async (entry: WorkoutEntryDTO) => {
    try {
      const res = (await sendExercise('DELETE', `/api/exercise/entries/${entry.id}`)) as { workout: WorkoutDTO | null };
      // Si era el último, se borró la sesión entera: deshacer es recuperarla. Si no, volver a añadir el ejercicio.
      const undo = res.workout === null ? () => sendExercise('POST', `${base}/restore`) : () => sendExercise('POST', `${base}/entries`, toEntryInput(entry.exercise, entry));
      toast(res.workout === null ? 'Era el único ejercicio: sesión eliminada.' : `Quitado: ${entry.exercise.name}.`, { ms: UNDO_MS, action: { label: 'Deshacer', run: undo } });
    } catch (e) {
      toastError(e, 'No se pudo quitar el ejercicio');
    }
  };

  return (
    <div className="ex-scope min-w-0 overflow-hidden rounded-2xl border border-line bg-surface">
      <button className="flex min-h-[64px] w-full items-center gap-2.5 px-3 py-2.5 text-left" onClick={() => setOpen(!open)} aria-expanded={open}
        aria-label={`${workoutTitle(workout)}, ${int(workout.kcal)} kcal. ${open ? 'Ocultar' : 'Ver'} el detalle`}>
        <SessionIcon kind={sessionKind(workout.entries)} />
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 font-semibold leading-snug">{workoutTitle(workout)}</div>
          <div className="truncate text-[12.5px] text-muted">{clock(workout.performedAt)} · {n} {n === 1 ? 'ejercicio' : 'ejercicios'} · {WORKOUT_SOURCE[workout.source]}</div>
        </div>
        <div className="flex flex-none items-center gap-1.5 whitespace-nowrap font-bold tabular-nums">
          {int(workout.kcal)} kcal
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
            className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </div>
      </button>
      {open && (
        <div className="border-t border-line px-3 pb-2 pt-1">
          {workout.entries.map((entry) => (
            <EntryRow key={entry.id} entry={entry} editing={editing} onInfo={setInfo} onRemove={() => void removeEntry(entry)} />
          ))}
          {workout.note && <p className="pt-2 text-[12.5px] text-ink2">{workout.note}</p>}
          <div className="flex flex-wrap items-center gap-2 pt-2.5">
            <button type="button" className="btn-lg min-w-0 flex-1" onClick={() => { sent.current = new Set(); setAdding(true); }}>+ Ejercicio</button>
            <button type="button" className="btn-lg min-w-0 flex-1" aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? '✓ Listo' : 'Corregir'}</button>
          </div>
          {/* Lejos de «Corregir» y sin peso visual: borrar no debe tocarse por error (y aun así se puede deshacer). */}
          <div className="mt-2 flex justify-end border-t border-grid">
            <button type="button" className="inline-flex min-h-11 items-center px-1 text-[13px] font-medium text-ink2 underline underline-offset-2" onClick={() => void removeWorkout()}>Eliminar sesión</button>
          </div>
        </div>
      )}
      {adding && (
        <AddExerciseSheet title="Añadir a la sesión" context={`Añadir a: ${workoutTitle(workout)}`} workoutId={workout.id} onClose={() => setAdding(false)}
          submit={{
            label: 'Añadir a la sesión',
            run: async (entries) => {
              for (const d of entries) {
                if (sent.current.has(d.key)) continue;
                await sendExercise('POST', `${base}/entries`, toEntryInput(d.exercise, d.amount));
                sent.current.add(d.key);
              }
              toast(entries.length === 1 ? `Añadido: ${entries[0]!.exercise.name}.` : `Añadidos ${entries.length} ejercicios.`);
            },
          }} />
      )}
      {info && <ExerciseInfoSheet exercise={info} onClose={() => setInfo(null)} />}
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

const Note = ({ text }: { text: string }) => <div className="rounded-2xl border border-line bg-surface px-3 py-1.5 text-[12.5px] italic text-muted">{text}</div>;

/**
 * Tarjeta a partir de un id (artefacto del chat). Si la sesión se eliminó, lo dice; como un borrado se puede deshacer,
 * la clave sigue viva y la tarjeta vuelve sola cuando el backend anuncia el cambio.
 */
export function WorkoutCardById({ id }: { id: string }) {
  const { data, error } = useSWR<WorkoutDTO | null>(`/api/exercise/workouts/${id}`, workoutFetcher, { shouldRetryOnError: false });
  if (data === null) return <Note text="Sesión de ejercicio eliminada" />;
  if (error) return <Note text="No se pudo cargar la sesión de ejercicio." />;
  if (!data) return <div className="h-[64px] animate-pulse rounded-2xl bg-surface2" />;
  return <WorkoutCard workout={data} defaultOpen />;
}
