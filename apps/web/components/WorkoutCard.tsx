'use client';
// Tarjeta de una sesión de ejercicio. Es LA MISMA en el chat (artefacto `workout`) y en la pestaña Ejercicio:
// sus entradas (minutos o series × repeticiones, carga, kcal), corregir en línea con los controles grandes, quitar un
// ejercicio, añadir otro (panel «Añadir ejercicio») y eliminar la sesión. Nada pide confirmación: se hace al momento
// y un aviso deja deshacerlo. Las kcal las recalcula la API; aquí solo se pinta lo que devuelve.
import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import type { ExerciseAmount, ExerciseDTO, WorkoutDTO, WorkoutEntryDTO } from '@nutrition/shared';
import { fetcher, sendExercise } from '@/lib/api';
import { amountText, toEntryInput, workoutTitle, WORKOUT_SOURCE } from '@/lib/exerciseLogic';
import { clock, int } from '@/lib/format';
import { AddExerciseSheet } from './AddExerciseSheet';
import { AmountControls } from './AmountControls';
import { ExerciseInfoSheet } from './ExerciseInfo';
import { toast, toastError } from './Toast';

const amountOf = (e: ExerciseAmount): ExerciseAmount => ({ minutes: e.minutes, sets: e.sets, reps: e.reps, weightKg: e.weightKg });
const PATCH_DELAY_MS = 350;

function EntryRow({ entry, editing, onInfo, onRemove }: { entry: WorkoutEntryDTO; editing: boolean; onInfo: (e: ExerciseDTO) => void; onRemove: () => void }) {
  // Borrador local SOLO mientras se toca: agrupa varios toques seguidos en una petición. Las kcal siguen viniendo del servidor.
  const [draft, setDraft] = useState<ExerciseAmount | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (next: ExerciseAmount) => {
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const body = next.minutes != null ? { minutes: next.minutes } : { sets: next.sets, reps: next.reps, weightKg: next.weightKg };
      sendExercise('PATCH', `/api/exercise/entries/${entry.id}`, body).catch((e: unknown) => toastError(e, 'No se pudo corregir')).finally(() => setDraft(null));
    }, PATCH_DELAY_MS);
  };
  const shown = draft ?? amountOf(entry);
  return (
    <div className="border-b border-grid py-1 last:border-b-0">
      <div className="flex items-center gap-2">
        <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => onInfo(entry.exercise)}
          aria-label={`${entry.exercise.name}: ${entry.exercise.animation ? 'cómo se hace' : 'qué trabaja'}`}>
          <span className="min-w-0 truncate">{entry.exercise.name}</span>
          {entry.exercise.animation && <span className="grid h-5 w-5 flex-none place-items-center rounded-full bg-surface2 text-[9px] text-ink2" aria-hidden>▶</span>}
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
  const n = workout.entries.length;
  const allCardio = n > 0 && workout.entries.every((e) => e.exercise.kind === 'CARDIO');
  const base = `/api/exercise/workouts/${workout.id}`;

  // Las escrituras no tocan el estado local: el backend anuncia el cambio y SWR recarga la tarjeta en todas partes.
  const removeWorkout = async () => {
    try {
      await sendExercise('DELETE', base);
      toast('Sesión eliminada.', { action: { label: 'Deshacer', run: () => sendExercise('POST', `${base}/restore`) } });
    } catch (e) {
      toastError(e, 'No se pudo eliminar la sesión');
    }
  };
  const removeEntry = async (entry: WorkoutEntryDTO) => {
    try {
      const res = (await sendExercise('DELETE', `/api/exercise/entries/${entry.id}`)) as { workout: WorkoutDTO | null };
      // Si era el último, se borró la sesión entera: deshacer es recuperarla. Si no, volver a añadir el ejercicio.
      const undo = res.workout === null ? () => sendExercise('POST', `${base}/restore`) : () => sendExercise('POST', `${base}/entries`, toEntryInput(entry.exercise, entry));
      toast(res.workout === null ? 'Era el único ejercicio: sesión eliminada.' : `Quitado: ${entry.exercise.name}.`, { action: { label: 'Deshacer', run: undo } });
    } catch (e) {
      toastError(e, 'No se pudo quitar el ejercicio');
    }
  };

  return (
    <div className="ex-scope min-w-0 overflow-hidden rounded-2xl border border-line bg-surface">
      <button className="flex min-h-[60px] w-full items-center gap-2.5 px-3 py-2.5 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div className="grid h-[42px] w-[42px] flex-none place-items-center rounded-xl bg-surface2 text-[22px]" aria-hidden>{allCardio ? '🏃' : '🏋️'}</div>
        <div className="min-w-0">
          <div className="truncate font-semibold">{workoutTitle(workout)}</div>
          <div className="truncate text-[12.5px] text-muted">{clock(workout.performedAt)} · {n} {n === 1 ? 'ejercicio' : 'ejercicios'} · {WORKOUT_SOURCE[workout.source]}</div>
        </div>
        <div className="ml-auto whitespace-nowrap text-right font-bold tabular-nums">
          {int(workout.kcal)} kcal
          <div className="text-[11.5px] font-medium text-muted">{open ? '▲ ocultar' : '▼ detalle'}</div>
        </div>
      </button>
      {open && (
        <div className="border-t border-line px-3 pb-3 pt-1">
          {workout.entries.map((entry) => (
            <EntryRow key={entry.id} entry={entry} editing={editing} onInfo={setInfo} onRemove={() => void removeEntry(entry)} />
          ))}
          {workout.note && <p className="pt-2 text-[12.5px] text-ink2">{workout.note}</p>}
          {workout.weightAssumed && <p className="pt-2 text-[12.5px] text-muted">Calculada con 70 kg porque no había peso anotado.</p>}
          <div className="flex flex-wrap items-center gap-2 pt-2.5">
            <button type="button" className="btn-lg min-w-0 flex-1" onClick={() => setAdding(true)}>+ Ejercicio</button>
            <button type="button" className="btn-lg min-w-0 flex-1" aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? '✓ Listo' : 'Corregir'}</button>
            <button type="button" className="btn-lg min-w-0 flex-1 !text-crit" onClick={() => void removeWorkout()}>Eliminar</button>
          </div>
        </div>
      )}
      {adding && (
        <AddExerciseSheet title="Añadir a la sesión" context={workoutTitle(workout)} onClose={() => setAdding(false)}
          submit={{
            label: 'Añadir a la sesión',
            run: async (entries) => {
              for (const d of entries) await sendExercise('POST', `${base}/entries`, toEntryInput(d.exercise, d.amount));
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
