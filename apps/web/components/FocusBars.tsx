'use client';
// «Qué trabaja y cuánto»: una barra por músculo de un ejercicio (el que más trabaja es el 100 %) y, en los músculos que
// se dividen en partes, un desplegable con el reparto entre ellas. Los números vienen de la API (`ExerciseDTO.focus`):
// aquí solo se pintan. Lo usan la ficha «Cómo se hace» y el detalle del músculo tocado.
import { useState } from 'react';
import { muscleOfPart, type ExerciseFocusDTO, type MuscleId, type MusclePartId } from '@nutrition/shared';
import { FOCUS_WORD } from '@/lib/exerciseLogic';
import { PartDiagram } from './PartDiagram';

const FILL = ['var(--m0)', 'var(--m1)', 'var(--m2)', 'var(--m3)'] as const;

// Cada parte, un tono del mismo rojo (la mayor, el más intenso); con una parte marcada, esa a tope y las demás apagadas.
const tone = (part: MusclePartId, i: number, mark?: MusclePartId | null) => (mark ? (part === mark ? 1 : 0.3) : 1 - i * 0.28);

// Color de una parte en el dibujo según lo que el ejercicio le dedica: la que más, intensa; la que casi no, suave.
const shareLevel = (share: number) => (share >= 45 ? 3 : share >= 20 ? 2 : share > 0 ? 1 : 0);

/** Reparto de un músculo entre sus partes: el dibujo del músculo coloreado, una barra partida y la leyenda. `mark` destaca una parte. */
export function PartSplit({ parts, mark }: { parts: ExerciseFocusDTO['parts']; mark?: MusclePartId | null }) {
  const muscle = parts[0] ? muscleOfPart(parts[0].part) : null;
  const shareOf = (p: MusclePartId) => parts.find((x) => x.part === p)?.share ?? 0;
  return (
    <div className="pop mt-1.5 rounded-xl bg-surface2 px-2.5 py-2">
      {muscle && <PartDiagram muscle={muscle} levelOf={(p) => shareLevel(shareOf(p))} part={mark ?? null} caption={(p) => `${shareOf(p)} %`} short className="mx-auto mb-2 max-w-[230px]" />}
      <div className="flex h-4 gap-[2px] overflow-hidden rounded-full shadow-[inset_0_1px_2px_rgba(0,0,0,0.14)]" aria-hidden="true">
        {parts.map((p, i) => (
          <i key={p.part} className="bar-grow grid h-full place-items-center text-[10px] font-bold not-italic leading-none text-white first:rounded-l-full last:rounded-r-full"
            style={{ width: `${p.share}%`, background: 'linear-gradient(180deg, color-mix(in srgb, var(--m3) 78%, white), var(--m3))', opacity: tone(p.part, i, mark), ['--i' as string]: i }}>
            {p.share >= 20 ? `${p.share} %` : ''}
          </i>
        ))}
      </div>
      <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-ink2">
        {parts.map((p, i) => (
          <li key={p.part} className={`flex items-center gap-1 ${mark === p.part ? 'font-bold text-ink' : ''}`}>
            <i aria-hidden className="block h-2 w-2 flex-none rounded-full bg-[var(--m3)]" style={{ opacity: tone(p.part, i, mark) }} />{p.label} <b className="tabular-nums text-ink">{p.share} %</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Reparto en pequeño para una fila de lista: los tres músculos que más trabaja el ejercicio, cada uno con su barrita. */
export function FocusMini({ focus }: { focus: ExerciseFocusDTO[] }) {
  return (
    <span className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-ink2">
      {focus.slice(0, 3).map((f) => (
        <span key={f.muscle} className="flex items-center gap-1 whitespace-nowrap">
          <span className="block h-1.5 w-7 flex-none overflow-hidden rounded-full bg-surface2" aria-hidden="true"><i className="block h-full rounded-full" style={{ width: `${f.share}%`, background: FILL[f.level] }} /></span>
          <span>{f.label}</span>
        </span>
      ))}
    </span>
  );
}

export function FocusBars({ focus, highlight, mark, openAll = false }: { focus: ExerciseFocusDTO[]; highlight?: MuscleId | null; mark?: MusclePartId | null; openAll?: boolean }) {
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
            </span>
            {/* La flecha va junto a la barra (hueco reservado en todas: las barras miden lo mismo y se comparan bien). */}
            <span className="mt-1 flex items-center gap-1.5" aria-hidden="true">
              <span className="block h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface2 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)]">
                <i className="bar-grow block h-full rounded-full" style={{ width: `${f.share}%`, background: `linear-gradient(180deg, color-mix(in srgb, ${FILL[f.level]} 78%, white), ${FILL[f.level]})`, ['--i' as string]: i }} />
              </span>
              {!openAll && <span className={`turn grid h-5 w-5 flex-none place-items-center rounded-full text-[11px] ${expandable ? 'bg-surface2 text-accent shadow-[0_0_0_1px_var(--line)]' : 'invisible'} ${shown ? 'rotate-180' : ''}`}>▾</span>}
            </span>
          </>
        );
        return (
          <li key={f.muscle} className="row-in" style={{ ['--i' as string]: i }}>
            {expandable && !openAll
              ? <button type="button" className="press block min-h-11 w-full text-left" aria-expanded={shown} onClick={() => setOpen(shown ? null : f.muscle)}
                  aria-label={`${f.label}: ${FOCUS_WORD[f.level].toLowerCase()}, ${f.share} %. ${shown ? 'Ocultar' : 'Ver'} el reparto entre sus partes`}>{bar}</button>
              : <div>{bar}</div>}
            {shown && <PartSplit parts={f.parts} mark={mark && f.parts.some((p) => p.part === mark) ? mark : null} />}
          </li>
        );
      })}
    </ul>
  );
}
