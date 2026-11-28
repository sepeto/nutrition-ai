'use client';
// Panel «Añadir ejercicio» (hoja inferior en móvil, ventana en escritorio). Paso 1: elegir del catálogo
// (ExercisePicker). Paso 2: ajustar la cantidad con controles grandes mientras el cuerpo y las kcal se actualizan en
// vivo con lo que devuelve POST /api/exercise/preview (la web no calcula). Se pueden encadenar varios ejercicios antes
// de guardar. Qué se hace al guardar lo decide quien lo abre (`submit`): crear una sesión, añadir a una existente o
// añadir a un día de la rutina.
import { useRef, useState } from 'react';
import type { ExerciseAmount, ExerciseDTO, MuscleId } from '@nutrition/shared';
import { amountText, defaultAmount, muscleNames, toEntryInput } from '@/lib/exerciseLogic';
import { dec, int } from '@/lib/format';
import { friendlyError, usePreview } from '@/lib/usePreview';
import { AmountControls } from './AmountControls';
import { ExerciseInfoSheet } from './ExerciseInfo';
import { ExercisePicker } from './ExercisePicker';
import { MoveAnimation } from './MoveAnimation';
import { BodyFigure } from './BodyFigure';
import { MuscleLegend } from './MuscleMap';
import { Sheet } from './Sheet';
import { WeightNudge } from './WeightNudge';

export interface DraftEntry { key: number; exercise: ExerciseDTO; amount: ExerciseAmount }

export interface AddExerciseProps {
  title?: string;
  /** Texto bajo el título: a qué se está añadiendo («Hoy», «Martes de la rutina»…). */
  context?: string;
  /** Abre el selector ya filtrado por este músculo. */
  initialMuscle?: MuscleId | null;
  /** Etiqueta del botón principal y lo que hace con los ejercicios elegidos. Si lanza un error, se enseña y no se cierra. */
  submit: { label: string; run: (entries: DraftEntry[], kcal: number | null) => Promise<void> };
  onClose: () => void;
}

const kcalText = (n: number) => (n < 10 ? dec(n) : int(n));

export function AddExerciseSheet({ title = 'Añadir ejercicio', context, initialMuscle = null, submit, onClose }: AddExerciseProps) {
  const [chain, setChain] = useState<DraftEntry[]>([]);
  const [current, setCurrent] = useState<DraftEntry | null>(null);
  const [info, setInfo] = useState<ExerciseDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [weightTick, setWeightTick] = useState(0);
  const nextKey = useRef(1);

  const all = current ? [...chain, current] : chain;
  const preview = usePreview(all.map((d) => toEntryInput(d.exercise, d.amount)), weightTick);
  const data = preview.data;
  // La respuesta trae las entradas en el orden enviado: mientras llega la nueva, las kcal de cada fila son las últimas conocidas.
  const kcalOf = (i: number, d: DraftEntry) => (data?.entries[i]?.exercise.id === d.exercise.id ? data.entries[i]!.kcal : null);

  const pick = (exercise: ExerciseDTO, last?: ExerciseAmount | null) => setCurrent({ key: nextKey.current++, exercise, amount: defaultAmount(exercise, last) });
  const addAnother = () => {
    if (current) setChain([...chain, current]);
    setCurrent(null);
  };
  const edit = (d: DraftEntry) => {
    setChain([...(current ? [...chain, current] : chain)].filter((x) => x.key !== d.key));
    setCurrent(d);
  };
  const save = async () => {
    if (!all.length || busy) return;
    setBusy(true);
    setError('');
    try {
      await submit.run(all, data && !preview.loading ? data.kcal : null);
      onClose();
    } catch (e) {
      setError(friendlyError(e, 'No se pudo guardar'));
      setBusy(false);
    }
  };

  const summary = all.length > 0 && (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline gap-1.5" aria-live="polite">
        <span className={`text-[30px] font-bold leading-none tabular-nums transition-opacity ${preview.loading ? 'opacity-50' : ''}`}>{data ? kcalText(data.kcal) : '—'}</span>
        <span className="text-[13px] font-medium text-muted">kcal {all.length > 1 ? `· ${all.length} ejercicios` : 'estimadas'}</span>
        <span className="ml-auto min-w-[70px] text-right text-[12px] text-muted" role="status">{preview.loading ? 'Calculando…' : ''}</span>
      </div>
      {preview.error && (
        <div className="flex items-center gap-2 rounded-xl bg-surface2 px-3 py-1.5 text-[13px]" role="alert">
          <span className="min-w-0 flex-1 text-crit">{preview.error}</span>
          <button type="button" className="btn flex-none" onClick={preview.retry}>Reintentar</button>
        </div>
      )}
    </div>
  );

  const chainList = (list: DraftEntry[], offset = 0) => list.length > 0 && (
    <ul className="card !py-1">
      {list.map((d, i) => (
        <li key={d.key} className="flex items-center gap-2 border-t border-grid py-1 first:border-t-0">
          <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left" onClick={() => edit(d)} aria-label={`Cambiar ${d.exercise.name}`}>
            <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{d.exercise.name}</span>
            <b className="whitespace-nowrap text-[13.5px] tabular-nums">{amountText(d.amount, d.exercise)}</b>
            <span className="w-[58px] flex-none text-right text-[13px] tabular-nums text-ink2">{kcalOf(i + offset, d) != null ? `${kcalText(kcalOf(i + offset, d)!)} kcal` : '…'}</span>
          </button>
          <button type="button" className="icon-btn !h-9 !w-9 text-crit" onClick={() => setChain(chain.filter((x) => x.key !== d.key))} aria-label={`Quitar ${d.exercise.name}`}><span aria-hidden>×</span></button>
        </li>
      ))}
    </ul>
  );

  const footer = all.length > 0 && (
    <div className="flex flex-col gap-2">
      {error && <p className="text-[13px] text-crit" role="alert">{error}</p>}
      <div className="flex gap-2">
        {current && <button type="button" className="btn-lg flex-none" disabled={busy} onClick={addAnother}>+ Añadir otro</button>}
        <button type="button" className="btn-lg btn-primary min-w-0 flex-1" disabled={busy} onClick={() => void save()}>
          <span className="truncate">{busy ? 'Guardando…' : submit.label}</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <Sheet title={current ? current.exercise.name : title} subtitle={current ? (context ? `${context} · ¿cuánto?` : '¿Cuánto has hecho?') : context ?? 'Elige un ejercicio'}
        onClose={onClose} onBack={current ? () => setCurrent(null) : undefined} footer={footer || undefined}>
        {current ? (
          <div key={current.key} className="flex flex-col gap-3.5">
            {summary}
            <div className={`grid items-center gap-3 ${current.exercise.animation ? 'grid-cols-[1.15fr_1fr]' : ''}`}>
              {current.exercise.animation && <MoveAnimation id={current.exercise.animation} primary={current.exercise.primaryMuscles} secondary={current.exercise.secondaryMuscles} cues={false} />}
              <div className={`transition-opacity duration-200 ${preview.loading ? 'opacity-60' : ''}`}>
                <BodyFigure levels={data?.levels ?? {}} size={current.exercise.animation ? 150 : 190} />
              </div>
            </div>
            <div className="-mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className="min-w-0 text-[12.5px] text-ink2">
                {data && data.primaryMuscles.length + data.secondaryMuscles.length > 0
                  ? <>Trabajas <b className="text-ink">{muscleNames(data.primaryMuscles.length ? data.primaryMuscles : data.secondaryMuscles)}</b>.</>
                  : 'El cuerpo se pinta según lo que apuntes.'}
              </p>
              <MuscleLegend />
            </div>
            <AmountControls exercise={current.exercise} value={current.amount} onChange={(amount) => setCurrent({ ...current, amount })} />
            <button type="button" className="btn-lg self-start" onClick={() => setInfo(current.exercise)}>
              <span aria-hidden>{current.exercise.animation ? '▶' : 'ⓘ'}</span>{current.exercise.animation ? 'Cómo se hace' : 'Qué trabaja'}
            </button>
            {data?.weightAssumed && <WeightNudge assumedKg={data.bodyWeightKg} onSaved={() => setWeightTick((t) => t + 1)} />}
            {chain.length > 0 && (
              <section aria-label="Ya añadidos a esta sesión">
                <div className="section !mx-0 !mt-0 mb-1">Ya añadidos</div>
                {chainList(chain)}
              </section>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {chain.length > 0 && (
              <section aria-label="Ejercicios elegidos" className="flex flex-col gap-2">
                {summary}
                {chainList(chain)}
                <div className="section !mx-0">Añadir otro</div>
              </section>
            )}
            <ExercisePicker initialMuscle={initialMuscle} onPick={(e, recent) => pick(e, recent?.last)} onInfo={setInfo} />
          </div>
        )}
      </Sheet>
      {info && (
        <ExerciseInfoSheet exercise={info} onClose={() => setInfo(null)}
          footer={!current ? <button type="button" className="btn-lg btn-primary w-full" onClick={() => { pick(info); setInfo(null); }}>Elegir este ejercicio</button> : undefined} />
      )}
    </>
  );
}
