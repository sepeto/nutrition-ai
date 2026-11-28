'use client';
// «Estira lo de hoy»: debajo de las sesiones del día, un estiramiento por cada músculo principal trabajado. Cada fila
// dice qué músculo estira y cómo se empieza; la «i» abre sus pasos y el botón lo apunta de un toque (2 × 30 s, con
// «Deshacer»). Los ya apuntados ese día desaparecen de la lista; si no queda ninguno, la tarjeta no sale.
import { useState } from 'react';
import { MUSCLE_LABEL, type ExerciseAmount, type ExerciseDTO, type MuscleId } from '@nutrition/shared';
import { STRETCH_AMOUNT, shortName, stretchesForDay } from '@/lib/exerciseLogic';
import { useCatalog } from '@/lib/useCatalog';
import { InfoIcon } from './ExerciseInfo';

export function StretchToday({ muscles, done, onQuick, onInfo }: {
  muscles: readonly MuscleId[]; done: ReadonlySet<string>;
  onQuick: (e: ExerciseDTO, amount: ExerciseAmount) => Promise<void>; onInfo: (e: ExerciseDTO) => void;
}) {
  const { catalog } = useCatalog();
  const [busy, setBusy] = useState<string | null>(null);
  const list = catalog ? stretchesForDay(catalog, muscles, done) : [];
  if (list.length === 0) return null;
  const add = async (e: ExerciseDTO) => {
    if (busy) return;
    setBusy(e.id);
    try { await onQuick(e, STRETCH_AMOUNT); } finally { setBusy(null); }
  };
  return (
    <>
      <h2 className="section">Estira lo de hoy</h2>
      <div className="card !py-1">
        <ul>
          {list.map(({ muscle, exercise }) => (
            <li key={exercise.id} className="flex items-center gap-2 border-t border-grid first:border-t-0">
              <button type="button" className="-ml-1.5 grid h-11 w-11 flex-none place-items-center" onClick={() => onInfo(exercise)} aria-label={`Cómo se hace: ${exercise.name}`}>
                <InfoIcon size={28} />
              </button>
              <span className="min-w-0 flex-1 py-2">
                <span className="block text-[11.5px] font-bold uppercase tracking-wide text-muted">{MUSCLE_LABEL[muscle]}</span>
                <span className="line-clamp-2 text-[14px] font-semibold leading-snug">{shortName(exercise)}</span>
              </span>
              <button type="button" disabled={busy !== null} onClick={() => void add(exercise)}
                className="press vol-soft inline-flex min-h-11 flex-none items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface2 px-3 text-[13px] font-bold tabular-nums disabled:opacity-60"
                aria-label={`Apuntar ${exercise.name}, 2 series de 30 segundos`}>
                <span aria-hidden className="text-accent">+</span>{busy === exercise.id ? 'Añadiendo…' : '2 × 30 s'}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
