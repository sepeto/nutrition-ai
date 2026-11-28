'use client';
// Panel «Añadir ejercicio» (hoja inferior en móvil, ventana en escritorio). Paso 1: elegir del catálogo
// (ExercisePicker; los atajos de «lo último» añaden con un toque, sin paso 2). Paso 2: ajustar la cantidad con
// controles grandes mientras el cuerpo y las kcal se actualizan en vivo con lo que devuelve POST /api/exercise/preview
// (la web no calcula). Se pueden encadenar varios ejercicios antes de guardar. Qué se hace al guardar lo decide quien
// lo abre (`submit`): crear una sesión, añadir a una existente o añadir a un día de la rutina. La cabecera dice
// siempre a qué se añade (`context`), y nada salta de sitio mientras se calcula: las líneas de resultado tienen su alto reservado.
import { useRef, useState } from 'react';
import type { ExerciseAmount, ExerciseDTO, MuscleId, MusclePartId } from '@nutrition/shared';
import { newClientId } from '@/lib/clientLog';
import { amountText, defaultAmount, kcalText, toEntryInput, workedText } from '@/lib/exerciseLogic';
import { friendlyError, usePreview } from '@/lib/usePreview';
import { AmountControls } from './AmountControls';
import { ExerciseInfoSheet, InfoIcon, hasMove } from './ExerciseInfo';
import { ExercisePicker } from './ExercisePicker';
import { MoveAnimation } from './MoveAnimation';
import { BodyFigure } from './BodyFigure';
import { MuscleLegend } from './MuscleMap';
import { Sheet } from './Sheet';
import { WeightNudge } from './WeightNudge';

export interface DraftEntry { key: number; exercise: ExerciseDTO; amount: ExerciseAmount }

export interface AddExerciseProps {
  title?: string;
  /** Texto bajo el título: a qué se está añadiendo («Añadir a: hoy, sábado 28», «Rutina · martes»…). */
  context?: string;
  /** Abre el selector ya filtrado por este músculo. */
  initialMuscle?: MuscleId | null;
  initialPart?: MusclePartId | null;
  /** Abre directamente en las cantidades de este ejercicio (elegido fuera, p. ej. en las sugerencias de un músculo). */
  initialExercise?: ExerciseDTO;
  /** Sesión a la que se añade, si ya existe: la vista previa se calcula con el peso de esa sesión. */
  workoutId?: string;
  /**
   * Etiqueta del botón principal y lo que hace con los ejercicios elegidos. Si lanza un error, se enseña y no se cierra.
   * `requestId` es el mismo en todos los reintentos del mismo contenido: quien guarda lo manda como `clientRequestId`
   * para que reintentar tras perder la respuesta no duplique la sesión.
   */
  submit: { label: string; run: (entries: DraftEntry[], kcal: number | null, requestId: string) => Promise<void> };
  onClose: () => void;
}

export function AddExerciseSheet({ title = 'Añadir ejercicio', context, initialMuscle = null, initialPart = null, initialExercise, workoutId, submit, onClose }: AddExerciseProps) {
  const [chain, setChain] = useState<DraftEntry[]>([]);
  const [current, setCurrent] = useState<DraftEntry | null>(() => (initialExercise ? { key: 0, exercise: initialExercise, amount: defaultAmount(initialExercise) } : null));
  const [info, setInfo] = useState<ExerciseDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [weightTick, setWeightTick] = useState(0);
  const nextKey = useRef(1);
  // Id de idempotencia: uno por contenido. Si se reintenta lo mismo, el mismo id; si se cambia algo, uno nuevo.
  const request = useRef({ content: '', id: '' });

  const all = current ? [...chain, current] : chain;
  const inputs = all.map((d) => toEntryInput(d.exercise, d.amount));
  const preview = usePreview(inputs, weightTick, workoutId);
  const data = preview.data;
  // La respuesta trae las entradas en el orden enviado: mientras llega la nueva, las kcal de cada fila son las últimas conocidas.
  const kcalOf = (i: number, d: DraftEntry) => (data?.entries[i]?.exercise.id === d.exercise.id ? data.entries[i]!.kcal : null);

  const draft = (exercise: ExerciseDTO, amount: ExerciseAmount): DraftEntry => ({ key: nextKey.current++, exercise, amount });
  const pick = (exercise: ExerciseDTO, last?: ExerciseAmount | null) => setCurrent(draft(exercise, defaultAmount(exercise, last)));
  /** Atajo de un toque: entra directamente en la lista con su última cantidad. */
  const quick = (exercise: ExerciseDTO, amount: ExerciseAmount) => setChain((c) => [...c, draft(exercise, defaultAmount(exercise, amount))]);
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
    const content = JSON.stringify(inputs);
    if (request.current.content !== content) request.current = { content, id: newClientId() };
    try {
      await submit.run(all, data && !preview.loading ? data.kcal : null, request.current.id);
      onClose();
    } catch (e) {
      setError(friendlyError(e, 'No se pudo guardar'));
      setBusy(false);
    }
  };

  // Alto fijo: la cifra, «Calculando…» y el aviso de error ocupan siempre lo mismo.
  const summary = all.length > 0 && (
    <div className="flex flex-col gap-2">
      <div className="flex h-[34px] items-baseline gap-1.5" aria-live="polite">
        <span className={`min-w-[2ch] text-[30px] font-bold leading-none tabular-nums transition-opacity ${preview.loading ? 'opacity-50' : ''}`}>{data ? kcalText(data.kcal) : '—'}</span>
        <span className="text-[13px] font-medium text-ink2">kcal {all.length > 1 ? `· ${all.length} ejercicios` : 'estimadas'}</span>
        <span className="ml-auto w-[84px] flex-none text-right text-[12px] text-muted" role="status">{preview.loading ? 'Calculando…' : ''}</span>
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
          <button type="button" className="icon-btn text-crit" onClick={() => setChain(chain.filter((x) => x.key !== d.key))} aria-label={`Quitar ${d.exercise.name}`}><span aria-hidden>×</span></button>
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

  const animated = current ? hasMove(current.exercise) : false;
  const worked = data ? workedText(data.primaryMuscles, data.secondaryMuscles) : '';

  return (
    <>
      <Sheet tall title={current ? current.exercise.name : title} subtitle={context ?? (current ? '¿Cuánto has hecho?' : 'Elige un ejercicio')}
        onClose={onClose} onBack={current ? () => setCurrent(null) : undefined} footer={footer || undefined}>
        {current ? (
          <div key={current.key} className="flex flex-col gap-3.5">
            {summary}
            <div className={`grid items-center gap-3 ${animated ? 'grid-cols-[1.15fr_1fr]' : ''}`}>
              {animated && current.exercise.animation && <MoveAnimation id={current.exercise.animation} primary={current.exercise.primaryMuscles} secondary={current.exercise.secondaryMuscles} cues={false} />}
              <div className={`transition-opacity duration-200 ${preview.loading ? 'opacity-70' : ''}`}>
                <BodyFigure levels={data?.focus ?? data?.levels ?? {}} size={animated ? 150 : 190} viewer={animated ? 200 : 240} compact />
              </div>
            </div>
            {/* Dos líneas reservadas: el texto cambia entre «Calculando» y los músculos sin mover lo de debajo. */}
            <div className="-mt-1 flex flex-col gap-1">
              <p className="min-h-[36px] text-[12.5px] leading-[18px] text-ink2">{worked || (data ? 'Este ejercicio mueve todo el cuerpo, suave.' : 'El cuerpo se pinta según lo que apuntes.')}</p>
              <MuscleLegend className="!justify-start" />
            </div>
            <AmountControls exercise={current.exercise} value={current.amount} onChange={(amount) => setCurrent({ ...current, amount })} />
            <button type="button" className="btn-lg self-start !pl-2" onClick={() => setInfo(current.exercise)}>
              <InfoIcon animated={animated} size={28} />{animated ? 'Cómo se hace' : 'Qué trabaja'}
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
            <ExercisePicker initialMuscle={initialMuscle} initialPart={initialPart} onPick={(e, recent) => pick(e, recent?.last)} onQuick={quick} onInfo={setInfo} />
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
