'use client';
// «Qué trabaja y cuánto»: una barra por músculo de un ejercicio (el que más trabaja es el 100 %) y, en los músculos que
// se dividen en partes, un desplegable con el reparto entre ellas. Los números vienen de la API (`ExerciseDTO.focus`):
// aquí solo se pintan. Lo usan la ficha «Cómo se hace» y el detalle del músculo tocado.
import { useState } from 'react';
import type { ExerciseFocusDTO, MuscleId, MusclePartId } from '@nutrition/shared';
import { FOCUS_WORD } from '@/lib/exerciseLogic';

const FILL = ['var(--m0)', 'var(--m1)', 'var(--m2)', 'var(--m3)'] as const;

/** Reparto de un músculo entre sus partes: una barra partida y la leyenda debajo. `mark` destaca una parte. */
export function PartSplit({ parts, mark }: { parts: ExerciseFocusDTO['parts']; mark?: MusclePartId | null }) {
  return (
    <div className="pop mt-1.5 rounded-xl bg-surface2 px-2.5 py-2">
      <div className="flex h-3 gap-[2px] overflow-hidden rounded-full" aria-hidden="true">
        {parts.map((p, i) => (
          <i key={p.part} className="bar-grow block h-full first:rounded-l-full last:rounded-r-full"
            style={{ width: `${p.share}%`, background: 'var(--m3)', opacity: mark ? (p.part === mark ? 1 : 0.28) : 1 - i * 0.28, ['--i' as string]: i }} />
        ))}
      </div>
      <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-ink2">
        {parts.map((p) => (
          <li key={p.part} className={mark === p.part ? 'font-bold text-ink' : ''}>{p.label} <b className="tabular-nums text-ink">{p.share} %</b></li>
        ))}
      </ul>
    </div>
  );
}

export function FocusBars({ focus, highlight, openAll = false }: { focus: ExerciseFocusDTO[]; highlight?: MuscleId | null; openAll?: boolean }) {
  const [open, setOpen] = useState<MuscleId | null>(highlight && focus.some((f) => f.muscle === highlight && f.parts.length) ? highlight : null);
  if (!focus.length) return <p className="text-[13px] text-ink2">Mueve todo el cuerpo, suave.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {focus.map((f, i) => {
        const expandable = f.parts.length > 0;
        const shown = expandable && (openAll || open === f.muscle);
        const bar = (
          <>
            <span className="flex items-baseline gap-2 text-[13.5px]">
              <b className={`min-w-0 flex-1 truncate ${highlight === f.muscle ? 'text-ink' : ''}`}>{f.label}</b>
              <span className="flex-none text-[12px] text-ink2">{FOCUS_WORD[f.level]}</span>
              <span className="w-11 flex-none text-right text-[12.5px] font-semibold tabular-nums">{f.share} %</span>
              {expandable && !openAll && <span aria-hidden className={`flex-none text-[11px] text-muted transition-transform duration-200 ${shown ? 'rotate-180' : ''}`}>▾</span>}
            </span>
            <span className="mt-1 block h-2.5 overflow-hidden rounded-full bg-surface2 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)]" aria-hidden="true">
              <i className="bar-grow block h-full rounded-full" style={{ width: `${f.share}%`, background: `linear-gradient(180deg, color-mix(in srgb, ${FILL[f.level]} 78%, white), ${FILL[f.level]})`, ['--i' as string]: i }} />
            </span>
          </>
        );
        return (
          <li key={f.muscle} className="row-in" style={{ ['--i' as string]: i }}>
            {expandable && !openAll
              ? <button type="button" className="press block min-h-11 w-full text-left" aria-expanded={shown} onClick={() => setOpen(shown ? null : f.muscle)}
                  aria-label={`${f.label}: ${FOCUS_WORD[f.level].toLowerCase()}, ${f.share} %. ${shown ? 'Ocultar' : 'Ver'} el reparto entre sus partes`}>{bar}</button>
              : <div>{bar}</div>}
            {shown && <PartSplit parts={f.parts} />}
          </li>
        );
      })}
    </ul>
  );
}
