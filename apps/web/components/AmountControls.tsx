'use client';
// Controles de cantidad de un ejercicio, pensados para el pulgar: − y + de 44 px con el número en medio (también se
// puede teclear), atajos (3 × 10, 30 min…) y carga opcional. Los usan el panel «Añadir ejercicio», la tarjeta de
// sesión al corregir y el editor de rutina. No calculan nada: solo cambian la cantidad y avisan con `onChange`.
import { useState } from 'react';
import type { ExerciseAmount, ExerciseDTO } from '@nutrition/shared';
import { AMOUNT_PRESETS, NECK_NOTE, NECK_PRESETS, amountMode, isNeckHold, nudge, parseAmount, type AmountField } from '@/lib/exerciseLogic';

const show = (v: number | null) => (v == null ? '' : String(v).replace('.', ','));

function Stepper({ label, unit, field, value, hold = false, optional = false, onChange }: {
  label: string; unit?: string; field: AmountField; value: number | null; hold?: boolean; optional?: boolean; onChange: (v: number | null) => void;
}) {
  // Mientras se teclea manda el texto; al salir del campo vuelve a mandar el valor guardado.
  const [typing, setTyping] = useState<string | null>(null);
  const atMin = field === 'weightKg' ? value == null : (value ?? 1) <= 1;
  const name = label.toLowerCase();
  return (
    <div className="min-w-0">
      <div className="mb-1 text-[12.5px] font-semibold text-ink2">{label}{optional && <span className="font-normal text-muted"> · opcional</span>}</div>
      <div className="flex items-center gap-1.5">
        <button type="button" className="icon-btn" disabled={atMin} onClick={() => { setTyping(null); onChange(nudge(field, value, -1, hold)); }} aria-label={`Menos ${name}`}><span aria-hidden>−</span></button>
        <div className="relative min-w-0 flex-1">
          <input className="field h-11 w-full min-w-0 !px-1 text-center text-[19px] font-bold tabular-nums" inputMode={field === 'weightKg' || field === 'minutes' ? 'decimal' : 'numeric'}
            value={typing ?? show(value)} placeholder={optional ? '—' : ''} aria-label={unit ? `${label} (${unit})` : label}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              setTyping(e.target.value);
              const v = parseAmount(field, e.target.value);
              if (v != null || (optional && !e.target.value.trim())) onChange(v);
            }}
            onBlur={() => setTyping(null)} />
          {unit && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11.5px] text-muted" aria-hidden>{unit}</span>}
        </div>
        <button type="button" className="icon-btn" onClick={() => { setTyping(null); onChange(nudge(field, value, 1, hold)); }} aria-label={`Más ${name}`}><span aria-hidden>+</span></button>
      </div>
    </div>
  );
}

/**
 * `exercise` decide qué se pide: minutos (cardio), series × segundos (isométricos) o series × repeticiones.
 * `presets` = false quita los atajos y `help` la explicación desplegable (para filas compactas).
 */
export function AmountControls({ exercise, value, onChange, presets = true, help = true }: {
  exercise: Pick<ExerciseDTO, 'kind' | 'secondsPerRep'> & Partial<Pick<ExerciseDTO, 'primaryMuscles' | 'stretch'>>; value: ExerciseAmount; onChange: (a: ExerciseAmount) => void; presets?: boolean; help?: boolean;
}) {
  const mode = amountMode(exercise);
  const hold = mode === 'hold';
  return (
    <div className="flex flex-col gap-3">
      {isNeckHold(exercise) && <p className="text-[12.5px] text-ink2">{NECK_NOTE}</p>}
      {presets && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Cantidades habituales">
          {(isNeckHold(exercise) ? NECK_PRESETS : AMOUNT_PRESETS[mode]).map((p) => (
            <button key={p.label} type="button" className="pill tabular-nums" aria-pressed={p.minutes === value.minutes && p.sets === value.sets && p.reps === value.reps}
              onClick={() => onChange({ ...value, minutes: p.minutes, sets: p.sets, reps: p.reps })}>{p.label}</button>
          ))}
        </div>
      )}
      {mode === 'minutes' ? (
        <Stepper label="Minutos" unit="min" field="minutes" value={value.minutes} onChange={(minutes) => minutes != null && onChange({ ...value, minutes })} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Stepper label="Series" field="sets" value={value.sets} onChange={(sets) => sets != null && onChange({ ...value, sets })} />
            <Stepper label={hold ? 'Segundos por serie' : 'Repeticiones'} unit={hold ? 's' : undefined} field="reps" hold={hold} value={value.reps} onChange={(reps) => reps != null && onChange({ ...value, reps })} />
          </div>
          <Stepper label="Carga" unit="kg" field="weightKg" optional value={value.weightKg} onChange={(weightKg) => onChange({ ...value, weightKg })} />
          {help && (
            <details className="text-[12.5px] text-ink2">
              <summary className="inline-flex min-h-8 cursor-pointer items-center font-semibold underline underline-offset-2">¿Qué es una serie?</summary>
              <p className="mt-1">
                {hold
                  ? 'Una serie es aguantar la postura sin parar. 3 × 30 s son tres veces de 30 segundos, descansando entre ellas.'
                  : 'Una serie es un grupo de repeticiones seguidas. 3 × 15 son tres tandas de 15, descansando entre ellas.'}
                {' '}La carga (mancuerna, barra) se apunta para que la recuerdes; no cambia las kcal.
              </p>
            </details>
          )}
        </>
      )}
    </div>
  );
}
