'use client';
// Del músculo tocado a sus mejores ejercicios. `MuscleFocusCard` va debajo del cuerpo: cuándo se trabajó por última vez,
// sus PARTES (dibujo ampliado y botones: al elegir una, la lista se queda con lo que la trabaja), y dos pestañas,
// «Fortalecer» y «Estirar», con los tres ejercicios más interesantes. Cada uno lleva su «cómo se hace» y un botón que lo
// apunta de un toque con la última cantidad (o abre las cantidades si nunca se ha hecho). `MuscleSheet` es la ficha
// completa detrás de «Ver todo sobre este músculo». El orden, el motivo y las series por parte vienen de
// GET /api/exercise/muscle/:id; aquí solo se pinta y se filtra.
import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { MUSCLE_PART_LABEL, muscleOfPart, partsOf, type ExerciseAmount, type ExerciseDTO, type MuscleFocusDTO, type MuscleLoadDTO, type MusclePartId, type MusclePartLoadDTO, type MuscleSuggestionDTO, type WeeklyExerciseDTO } from '@nutrition/shared';
import { fetcher } from '@/lib/api';
import { FOCUS_CARD_COUNT, FOCUS_SHEET_COUNT, PERIOD_WHEN, PLACE_FILTERS, amountText, filterExercises, lastWorkedText, loadText, placeLabel, effortOf, setsText, shortName, stretchLead, stretchesOfPart, NECK_NOTE, suggestionWhy, suggestionsIn, suggestionsOfPart, weekBarScale, LEVEL_LABEL, type PlaceFilter } from '@/lib/exerciseLogic';
import { PART_INFO, PART_SHAPES } from '@/lib/partShapes';
import { useCatalog } from '@/lib/useCatalog';
import { InfoIcon, hasMove } from './ExerciseInfo';
import { LevelDot } from './MuscleMap';
import { PartDiagram } from './PartDiagram';
import { Sheet } from './Sheet';

export interface MuscleFocusActions {
  /** Apuntar de un toque con esa cantidad (la última que hizo). */
  onQuick: (e: ExerciseDTO, amount: ExerciseAmount) => Promise<void>;
  /** Elegirlo y pasar a las cantidades (no hay «última vez»). */
  onPick: (e: ExerciseDTO) => void;
  onInfo: (e: ExerciseDTO) => void;
  /** Abrir el buscador filtrado por este músculo (y por una de sus partes, si se está mirando una). */
  onAll: (part?: MusclePartId | null) => void;
}

/** Lo que se sabe de un músculo tocado. Con `null` no pide nada. La tarjeta, la ficha y la etiqueta comparten la petición. */
export const useFocus = (muscle: string | null) => useSWR<MuscleFocusDTO>(muscle ? `/api/exercise/muscle/${muscle}` : null, fetcher, { keepPreviousData: false, errorRetryCount: 2 });

const FILL = ['var(--m0)', 'var(--m1)', 'var(--m2)', 'var(--m3)'] as const;
const TIP_CHEVRON = <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>;

function Rows({ list, muscle, actions, hideWhy = false, part = null }: { list: MuscleSuggestionDTO[]; muscle: MuscleLoadDTO['muscle']; actions: MuscleFocusActions; hideWhy?: boolean; part?: MusclePartId | null }) {
  const [busy, setBusy] = useState<string | null>(null);
  const quick = async (s: MuscleSuggestionDTO) => {
    if (busy || !s.last) return;
    setBusy(s.exercise.id);
    try { await actions.onQuick(s.exercise, s.last); } finally { setBusy(null); }
  };
  return (
    <ul>
      {list.map((s, i) => {
        const animated = hasMove(s.exercise);
        const effort = effortOf(s.exercise, muscle, part);
        // Con una parte elegida, repetir «Parte: …» en cada fila sobra: solo se dice si es de los que ya haces.
        const why = hideWhy ? (s.reason === 'usual' ? suggestionWhy(s, muscle) : '') : suggestionWhy(s, muscle);
        return (
          <li key={s.exercise.id} className="row-in flex items-center gap-2 border-t border-grid first:border-t-0" style={{ ['--i' as string]: i }}>
            <button type="button" className="-ml-1.5 grid h-11 w-11 flex-none place-items-center" onClick={() => actions.onInfo(s.exercise)}
              aria-label={`${animated ? 'Cómo se hace' : 'Qué trabaja'}: ${s.exercise.name}`}>
              <InfoIcon animated={animated} size={28} />
            </button>
            <span className="min-w-0 flex-1 py-1.5">
              <span className="line-clamp-2 text-[14px] font-semibold leading-snug">{shortName(s.exercise)}</span>
              <span className="block truncate text-[12px] text-ink2">{placeLabel(s.exercise)}{why && <> · <span className="font-semibold text-ink">{why}</span></>}</span>
              {effort && (
                <span className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-ink2">
                  <span className="block h-2 w-14 flex-none overflow-hidden rounded-full bg-surface2 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)]" aria-hidden="true">
                    <i className="bar-grow block h-full rounded-full" style={{ width: `${effort.share}%`, background: `linear-gradient(180deg, color-mix(in srgb, ${FILL[effort.level]} 75%, white), ${FILL[effort.level]})`, ['--i' as string]: i }} />
                  </span>
                  <span className="truncate">{effort.text}</span>
                </span>
              )}
            </span>
            {s.last ? (
              <button type="button" disabled={busy !== null} onClick={() => void quick(s)}
                className="press vol-soft inline-flex min-h-11 flex-none items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface2 px-3 text-[13px] font-bold tabular-nums disabled:opacity-60"
                aria-label={`Añadir ${s.exercise.name}, ${amountText(s.last, s.exercise)} (lo último que hiciste)`}>
                <span aria-hidden className="text-accent">+</span>{busy === s.exercise.id ? 'Añadiendo…' : amountText({ ...s.last, weightKg: null }, s.exercise)}
              </button>
            ) : (
              <button type="button" onClick={() => actions.onPick(s.exercise)}
                className="press vol-soft inline-flex min-h-11 flex-none items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface2 px-3 text-[13px] font-bold"
                aria-label={`Añadir ${s.exercise.name}: elegir cantidad`}>
                <span aria-hidden className="text-accent">+</span>Añadir
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const RowsSkeleton = ({ rows }: { rows: number }) => (
  <div role="status" aria-label="Cargando ejercicios">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="flex min-h-[52px] items-center gap-2 border-t border-grid first:border-t-0">
        <span className="skel h-7 w-7 flex-none !rounded-full" />
        <span className="flex min-w-0 flex-1 flex-col gap-1.5"><span className="skel h-3.5" style={{ width: `${48 + i * 14}%` }} /><span className="skel h-3 w-2/5" /></span>
        <span className="skel h-9 w-20 flex-none !rounded-full" />
      </div>
    ))}
  </div>
);

const Failed = ({ retry }: { retry: () => void }) => (
  <div className="flex items-center gap-3 py-2 text-[13px]" role="alert">
    <p className="min-w-0 flex-1 text-ink2">No pudimos cargar los ejercicios de este músculo.</p>
    <button type="button" className="btn-lg flex-none" onClick={retry}>Reintentar</button>
  </div>
);

/** Cuántos ejercicios enseñará el buscador con este músculo (principal o de apoyo): el número del enlace. */
function useTotal(muscle: MuscleLoadDTO['muscle']): number | null {
  const { catalog } = useCatalog();
  return catalog ? filterExercises(catalog, { muscle }).length : null;
}

/**
 * Las partes de un músculo: dibujo ampliado (cada parte con el color de su carga de 7 días; sin trabajar, a rayas) y un
 * botón por parte con sus series. El dibujo se puede tocar, pero los botones son el control de verdad (teclado y lector
 * de pantalla). Lo elegido se marca con tinta y un ✓, nunca con rojo: aquí el rojo es carga.
 */
function PartPicker({ muscle, parts, part, onPart, counts, draw = true }: { muscle: MuscleLoadDTO['muscle']; parts: MusclePartLoadDTO[] | null; part: MusclePartId | null; onPart: (p: MusclePartId | null) => void; counts: boolean; draw?: boolean }) {
  const view = PART_SHAPES[muscle];
  const levelOf = (p: MusclePartId) => parts?.find((x) => x.part === p)?.level ?? 0;
  const [tip, setTip] = useState(true);
  const chosen = part ? parts?.find((x) => x.part === part) : null;
  const chip = (on: boolean) => `press flex min-h-11 min-w-0 items-center gap-1.5 rounded-full border px-3 text-left text-[13px] font-semibold ${on ? 'border-ink bg-surface2 text-ink shadow-[inset_0_0_0_1px_var(--ink)]' : 'border-line bg-surface text-ink2'}`;
  const half = parts?.some((p) => !Number.isInteger(p.sets));
  return (
    <div className="mt-1 border-t border-grid pt-2">
      <div className="text-[12.5px] font-bold">Sus partes <span className="font-normal text-ink2">· {counts ? 'series en los últimos 7 días' : 'elige cuál estirar'}</span></div>
      {view && draw && (
        <>
          <PartDiagram muscle={muscle} levelOf={levelOf} part={part} onPart={(p) => { onPart(p); setTip(true); }} className="mx-auto mt-1 max-w-[300px]" />
          <p className="min-h-[34px] text-center text-[11.5px] text-muted">{view.note}. Toca una parte.</p>
        </>
      )}
      <div className="mt-1.5 grid grid-cols-2 gap-1.5" role="group" aria-label="Parte del músculo">
        <button type="button" className={`${chip(part === null)} ${partsOf(muscle).length % 2 === 0 ? 'col-span-2' : ''}`} aria-pressed={part === null} onClick={() => onPart(null)}>
          <span aria-hidden className="w-3 flex-none text-center">{part === null ? '✓' : ''}</span>Todo el músculo
        </button>
        {partsOf(muscle).map((id) => {
          const p = parts?.find((x) => x.part === id);
          const on = part === id;
          return (
            <button key={id} type="button" className={chip(on)} aria-pressed={on} onClick={() => { onPart(on ? null : id); setTip(true); }}
              aria-label={p ? `${MUSCLE_PART_LABEL[id]}: ${setsText(p.sets)} series en 7 días, ${LEVEL_LABEL[p.level].toLowerCase()}` : MUSCLE_PART_LABEL[id]}>
              {on ? <span aria-hidden className="w-3 flex-none text-center">✓</span> : <LevelDot level={p?.level ?? 0} />}
              <span className="min-w-0 flex-1 truncate">{MUSCLE_PART_LABEL[id]}</span>
              {counts && <span className="flex-none font-normal tabular-nums text-ink2">{p ? `${setsText(p.sets)} ${p.sets === 1 ? 'serie' : 'series'}` : '…'}</span>}
            </button>
          );
        })}
      </div>
      {half && counts && <p className="mt-1 text-[11.5px] text-muted">Media serie: un ejercicio en el que esa parte solo ayuda.</p>}
      {/* Detalle de la parte elegida: su cabecera lo abre y lo cierra, y se pliega con suavidad (no aparece ni desaparece de golpe). */}
      {part && (
        <div key={part} className={`vol pop relative mt-2 ${chosen && chosen.level === 0 ? 'vol-flat' : ''}`}>
          <button type="button" className="press flex min-h-11 w-full items-center gap-2 px-3 py-1.5 text-left" aria-expanded={tip} onClick={() => setTip(!tip)}>
            <LevelDot level={chosen?.level ?? 0} />
            <span className="min-w-0 flex-1 text-[13.5px] leading-tight">
              <b>{MUSCLE_PART_LABEL[part]}</b>
              {chosen && <span className="block text-[12px] text-ink2">{setsText(chosen.sets)} {chosen.sets === 1 ? 'serie' : 'series'} en 7 días · {LEVEL_LABEL[chosen.level].toLowerCase()} para una semana</span>}
            </span>
            <span className={`turn grid h-7 w-7 flex-none place-items-center rounded-full bg-surface text-accent shadow-[0_0_0_1px_var(--line)] ${tip ? 'rotate-180' : ''}`}>{TIP_CHEVRON}</span>
            <span className="sr-only">{tip ? 'Cerrar el detalle de esta parte' : 'Abrir el detalle de esta parte'}</span>
          </button>
          <div className="fold" data-open={tip}>
            <div>
              <div className="px-3 pb-2.5">
                {chosen && (
                  <span className="block h-2.5 overflow-hidden rounded-full bg-surface2 shadow-[inset_0_1px_2px_rgba(0,0,0,0.14)]" aria-hidden="true">
                    <i className="bar-grow block h-full rounded-full" style={{ width: `${Math.max(chosen.sets > 0 ? 6 : 0, (chosen.sets / Math.max(1, ...(parts ?? []).map((p) => p.sets))) * 100)}%`, background: `linear-gradient(180deg, color-mix(in srgb, ${FILL[chosen.level]} 70%, white), ${FILL[chosen.level]})` }} />
                  </span>
                )}
                <p className="mt-1.5 text-[12.5px] leading-snug text-ink2">{PART_INFO[part]}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type Mode = 'train' | 'stretch';

/** Conmutador «Fortalecer / Estirar» (solo si ese músculo tiene estiramientos). */
function ModeTabs({ mode, onMode }: { mode: Mode; onMode: (m: Mode) => void }) {
  return (
    <div className="seg-lg mt-2 w-full" role="group" aria-label="Qué quieres hacer con este músculo">
      <button type="button" className="flex-1" aria-pressed={mode === 'train'} onClick={() => onMode('train')}>Fortalecer</button>
      <button type="button" className="flex-1" aria-pressed={mode === 'stretch'} onClick={() => onMode('stretch')}>Estirar</button>
    </div>
  );
}

const STRETCH_NOTE = 'Aguanta 20-30 s sin rebotes: debe tirar, no doler. Si ya te duele, hazlo más suave; si el dolor es fuerte o no se pasa en unos días, no lo fuerces. Los estiramientos no cuentan como series.';

/**
 * Tarjeta de debajo del cuerpo: última vez, partes, «Fortalecer / Estirar», los mejores (tres; cinco con una parte
 * elegida) y los dos enlaces. Nada salta: el selector de partes ocupa su sitio desde el primer momento (se sabe qué
 * músculos lo tienen sin esperar al servidor) y la lista reserva el alto de tres filas.
 */
export function MuscleFocusCard({ load, actions, onMore, part: chosenPart, onPart: setPart }: { load: MuscleLoadDTO; actions: MuscleFocusActions; onMore: () => void; part: MusclePartId | null; onPart: (p: MusclePartId | null) => void }) {
  const { data, error, mutate } = useFocus(load.muscle);
  const total = useTotal(load.muscle);
  const part = chosenPart && muscleOfPart(chosenPart) === load.muscle ? chosenPart : null; // una parte de otro músculo no cuenta
  const [mode, setMode] = useState<Mode>('train');
  const name = load.label.toLowerCase();
  const hasParts = partsOf(load.muscle).length > 0;
  const stretch = data ? stretchesOfPart(data.stretches, part, load.muscle) : { list: [], whole: false };
  const list = !data ? [] : mode === 'stretch' ? stretch.list : suggestionsOfPart(data.suggestions, part, load.muscle, part ? data.partOrder?.[part] : undefined);
  const partName = part ? MUSCLE_PART_LABEL[part].toLowerCase() : null;
  return (
    <section id="muscle-focus" className="vol-soft row-in mt-2 scroll-mt-3 rounded-2xl border border-line bg-surface px-3 py-2" aria-label={`Ejercicios para ${name}`}>
      <h3 className="text-[14px] font-bold">{mode === 'stretch' ? 'Para estirar' : 'Para fortalecer'}: {name}</h3>
      <p className="min-h-[18px] text-[12px] text-ink2">{data && mode === 'train' ? lastWorkedText(data.daysSince) : ''}</p>
      {hasParts && <PartPicker muscle={load.muscle} parts={data?.parts ?? null} part={part} onPart={setPart} counts={mode === 'train'} draw={false} />}
      {(!data || data.stretches.length > 0) && <ModeTabs mode={mode} onMode={setMode} />}
      <div className="min-h-[164px]">
        {hasParts && (
          <p className="min-h-[26px] pt-2 text-[12px] font-semibold text-ink2">
            {!data ? '' : !part ? (mode === 'stretch' ? 'Para todo el músculo' : 'Los mejores, uno de cada parte') : mode === 'stretch' ? stretchLead(stretch, part, name) : `Ejercicios para la parte: ${partName}`}
          </p>
        )}
        {error && !data ? <Failed retry={() => void mutate()} />
          : !data ? <RowsSkeleton rows={FOCUS_CARD_COUNT} />
            : list.length === 0 ? <p className="py-2 text-[13px] text-ink2">{part ? 'Ningún ejercicio del catálogo para esta parte.' : mode === 'stretch' ? 'Ningún estiramiento del catálogo para este músculo.' : 'Ningún ejercicio del catálogo lo trabaja como principal.'}</p>
              : <Rows list={list.slice(0, part ? FOCUS_SHEET_COUNT : FOCUS_CARD_COUNT)} muscle={load.muscle} actions={actions} hideWhy={part !== null && mode === 'train'} part={mode === 'train' ? part : null} key={`${mode}-${part ?? 'todo'}`} />}
        {mode === 'stretch' && list.length > 0 && <p className="pb-1 text-[12px] text-muted">{STRETCH_NOTE}</p>}
        {mode === 'train' && load.muscle === 'cuello' && list.length > 0 && <p className="pb-1 text-[12px] text-muted">{NECK_NOTE}</p>}
      </div>
      <div className="mt-1 flex flex-col gap-2 border-t border-grid pt-2 sm:flex-row">
        <button type="button" className="btn-lg press min-w-0 flex-1" onClick={() => actions.onAll(mode === 'train' ? part : null)}>
          <span className="truncate">{part && mode === 'train' ? `Ver todos los de esta parte →` : `Ver ${total === null ? 'todos los' : `los ${total}`} ejercicios en el buscador →`}</span>
        </button>
        <button type="button" className="btn-lg press min-w-0 flex-1" onClick={onMore}><span className="truncate">Ver todo sobre este músculo</span></button>
      </div>
    </section>
  );
}

/**
 * Etiqueta del músculo tocado, con su detalle desplegable: cerrada es una línea (nombre, carga y un avance del mejor
 * ejercicio); abierta, un panel con volumen que sale por encima de lo de debajo (no empuja nada) con la carga, la última
 * vez, sus partes en barras, qué le dedica el mejor ejercicio y un botón para añadirlo. Se abre y se cierra con la
 * etiqueta, con ✕ o con Esc, y se cierra sola al tocar otro músculo.
 */
export function MuscleTip({ load, loadLine, actions, onPart }: { load: MuscleLoadDTO | null; loadLine: string; actions: MuscleFocusActions; onPart: (p: MusclePartId) => void }) {
  const { data } = useFocus(load?.muscle ?? null);
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [load?.muscle]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!load) {
    return <div className="mt-1 flex min-h-[52px] items-center rounded-2xl bg-surface2 px-3 py-1 text-[13px] text-ink2" aria-live="polite">Toca un músculo para ver cuánto lo has trabajado y sus mejores ejercicios.</div>;
  }
  const best = data?.muscle === load.muscle ? data.suggestions[0] : undefined;
  const effort = best ? effortOf(best.exercise, load.muscle) : null;
  const top = Math.max(1, ...(data?.parts ?? []).map((p) => p.sets));
  const go = () => { setOpen(false); document.getElementById('muscle-focus')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  return (
    <div className={`relative mt-1 ${open ? 'z-30' : ''}`} aria-live="polite">
      {/* Velo: separa el detalle de lo de debajo y lo cierra al tocar fuera. */}
      {open && <button type="button" aria-hidden tabIndex={-1} onClick={() => setOpen(false)} className="veil fixed inset-0 z-0 cursor-default bg-black/20 backdrop-blur-[2px]" />}
      <button type="button" aria-expanded={open} aria-controls="muscle-tip" onClick={() => setOpen(!open)}
        className={`press relative z-10 flex min-h-[52px] w-full items-center gap-2 rounded-2xl px-3 py-1 text-left ${open ? 'bg-surface shadow-[inset_0_0_0_1.5px_var(--ink)]' : 'vol-soft bg-surface2'}`}>
        <LevelDot level={load.level} />
        <span className="min-w-0 flex-1 text-[13.5px] leading-tight"><b>{load.label}</b><span className="block truncate text-[12.5px] text-ink2">{loadLine}</span></span>
        {best && !open && (
          <span className="flex max-w-[46%] flex-none flex-col items-end text-right text-[12px] leading-tight">
            <span className="max-w-full truncate font-semibold text-ink">{shortName(best.exercise)}</span>
            <span className="whitespace-nowrap text-ink2">{best.reason === 'usual' ? 'Lo sueles hacer' : 'Prueba este'}</span>
          </span>
        )}
        <span className={`turn grid h-8 w-8 flex-none place-items-center rounded-full bg-surface text-accent shadow-[0_0_0_1px_var(--line)] ${open ? 'rotate-180' : ''}`}>{TIP_CHEVRON}</span>
        <span className="sr-only">{open ? 'Cerrar el detalle' : 'Ver el detalle'}</span>
      </button>
      {open && (
        <div id="muscle-tip" className="vol pop absolute inset-x-0 top-full z-10 mt-1.5 p-3" role="group" aria-label={`Detalle de ${load.label.toLowerCase()}`}>
          <button type="button" className="press absolute right-0.5 top-0.5 grid h-11 w-11 place-items-center" aria-label="Cerrar el detalle" onClick={() => setOpen(false)}>
            <span aria-hidden className="grid h-6 w-6 place-items-center rounded-full bg-surface2 text-[12px] font-bold text-ink2">✕</span>
          </button>
          <p className="pr-10 text-[13px] text-ink2"><b className="text-ink first-letter:uppercase">{loadLine}</b>{data && data.daysSince !== 0 ? ` ${lastWorkedText(data.daysSince)}` : ''}</p>
          {data && data.parts.length > 0 && (
            <div className="mt-2">
              <div className="text-[12px] font-bold">Por partes <span className="font-normal text-ink2">· series en 7 días · toca una para ver sus ejercicios</span></div>
              <ul className="mt-0.5 flex flex-col">
                {data.parts.map((p, i) => (
                  <li key={p.part} className="row-in" style={{ ['--i' as string]: i }}>
                    <button type="button" className="press flex min-h-11 w-full items-center gap-2 text-left text-[12.5px]" onClick={() => { onPart(p.part); go(); }}
                      aria-label={`${p.label}: ${setsText(p.sets)} series en 7 días. Ver sus ejercicios`}>
                    <span className="w-[68px] flex-none truncate font-semibold">{p.label}</span>
                    <span className="block h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface2 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)]" aria-hidden="true">
                      <i className="bar-grow block h-full rounded-full" style={{ width: `${Math.max(p.sets > 0 ? 6 : 0, (p.sets / top) * 100)}%`, background: FILL[p.level], ['--i' as string]: i }} />
                    </span>
                    <span className="w-[62px] flex-none text-right tabular-nums text-ink2">{setsText(p.sets)} {p.sets === 1 ? 'serie' : 'series'}</span>
                    <span aria-hidden className="flex-none text-[13px] text-accent">›</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {best ? (
            <div className="mt-2.5 border-t border-grid pt-2">
              <div className="text-[12px] font-bold">{best.reason === 'usual' ? 'Lo que sueles hacer' : 'Para trabajarlo, prueba'}</div>
              <div className="mt-1 flex items-center gap-2">
                <button type="button" className="press -ml-1.5 grid h-11 w-11 flex-none place-items-center" onClick={() => actions.onInfo(best.exercise)} aria-label={`Cómo se hace: ${best.exercise.name}`}>
                  <InfoIcon animated={hasMove(best.exercise)} size={28} />
                </button>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-[14px] font-semibold leading-snug">{shortName(best.exercise)}</span>
                  <span className="block truncate text-[12px] text-ink2">{placeLabel(best.exercise)}{effort ? ` · ${effort.text.toLowerCase()}` : ''}</span>
                </span>
                <button type="button" className="press vol-soft inline-flex min-h-11 flex-none items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface2 px-3 text-[13px] font-bold tabular-nums"
                  onClick={() => { setOpen(false); if (best.last) void actions.onQuick(best.exercise, best.last); else actions.onPick(best.exercise); }}
                  aria-label={best.last ? `Añadir ${best.exercise.name}, ${amountText(best.last, best.exercise)} (lo último que hiciste)` : `Añadir ${best.exercise.name}: elegir cantidad`}>
                  <span aria-hidden className="text-accent">+</span>{best.last ? amountText({ ...best.last, weightKg: null }, best.exercise) : 'Añadir'}
                </button>
              </div>
            </div>
          ) : !data && <div className="skel mt-2.5 h-11" role="status" aria-label="Cargando" />}
          <button type="button" className="btn-lg btn-primary press mt-2.5 w-full" onClick={go}>Ver todos sus ejercicios ↓</button>
        </div>
      )}
    </div>
  );
}

/** Ficha del músculo: carga del periodo frente a la zona orientativa, última vez, los mejores ejercicios por sitio y sus estiramientos. */
export function MuscleSheet({ load, week, actions, onClose }: { load: MuscleLoadDTO; week: WeeklyExerciseDTO | undefined; actions: MuscleFocusActions; onClose: () => void }) {
  const { data, error, mutate } = useFocus(load.muscle);
  const total = useTotal(load.muscle);
  const [place, setPlace] = useState<PlaceFilter | null>(null);
  const inWeek = week?.muscles.find((m) => m.muscle === load.muscle);
  const scale = week && inWeek ? weekBarScale(inWeek.sets, week.setsReference) : null;
  const list = data ? suggestionsIn(data.suggestions, place) : [];
  return (
    <Sheet title={load.label} subtitle="Cuánto lo trabajas y con qué" onClose={onClose}>
      <div className="flex flex-col gap-3">
        {week && inWeek && scale && (
          <div className="card">
            <div className="flex items-center gap-2 text-[13.5px]">
              <LevelDot level={inWeek.level} />
              <b className="min-w-0 flex-1 first-letter:uppercase">{loadText(inWeek, 'week', PERIOD_WHEN[week.period])}</b>
            </div>
            <span className="relative mt-2 block h-3 overflow-hidden rounded-full bg-surface2" aria-hidden="true">
              <i className="absolute inset-y-0 border-x border-dashed border-muted bg-grid" style={{ left: `${scale.bandLeft}%`, width: `${scale.bandWidth}%` }} />
              <i className="absolute inset-y-[2px] left-0 rounded-full" style={{ width: `${scale.width(inWeek.sets)}%`, background: `var(--m${inWeek.level || 1})` }} />
            </span>
            <p className="mt-1.5 text-[12.5px] text-ink2">
              {data ? `${lastWorkedText(data.daysSince)} ` : ''}Zona orientativa: de {setsText(week.setsReference.min)} a {setsText(week.setsReference.max)} series {PERIOD_WHEN[week.period]}.
            </p>
          </div>
        )}
        <div className="chip-row" role="group" aria-label="Filtrar por dónde o con qué">
          {[{ id: null, label: 'Todos' }, ...PLACE_FILTERS.filter((f) => f.id !== 'stretch' && f.id !== 'cardio')].map((f) => (
            <button key={f.id ?? 'all'} type="button" aria-pressed={place === f.id} onClick={() => setPlace(f.id)}
              className={`min-h-11 flex-none rounded-full px-3.5 text-[13px] font-semibold ${place === f.id ? 'border border-ink bg-surface2 text-ink shadow-[inset_0_0_0_1px_var(--ink)]' : 'border border-line bg-surface text-ink2'}`}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="card !py-1">
          {error && !data ? <Failed retry={() => void mutate()} />
            : !data ? <RowsSkeleton rows={FOCUS_SHEET_COUNT} />
              : list.length === 0 ? <p className="py-3 text-[13px] text-ink2">No hay ninguno así en el catálogo que lo trabaje como principal.</p>
                : <Rows list={list.slice(0, FOCUS_SHEET_COUNT)} muscle={load.muscle} actions={actions} />}
        </div>
        {data && data.stretches.length > 0 && (
          <>
            <h3 className="section">Para estirarlo</h3>
            <div className="card !py-1">
              <Rows list={data.stretches} muscle={load.muscle} actions={actions} />
              <p className="border-t border-grid py-2 text-[12px] text-muted">{STRETCH_NOTE}</p>
            </div>
          </>
        )}
        <button type="button" className="btn-lg press w-full" onClick={() => actions.onAll()}>
          <span className="truncate">Ver {total === null ? 'todos los' : `los ${total}`} ejercicios en el buscador →</span>
        </button>
      </div>
    </Sheet>
  );
}

// Desde qué punto del cuerpo «sale» el zoom de cada músculo (porcentajes de la figura).
const ZOOM_ORIGIN: Partial<Record<MuscleLoadDTO['muscle'], string>> = { pecho: '50% 26%', hombros: '50% 20%', gluteos: '50% 50%', cuello: '50% 10%' };

/**
 * Zoom del músculo tocado, encima del cuerpo: su dibujo ampliado con cada parte pintada según sus series de 7 días.
 * Tocar una parte la elige (y la tarjeta de debajo cambia sus ejercicios); «Cuerpo entero» vuelve a la figura.
 */
export function MuscleZoom({ load, part: chosenPart, onPart, onClose }: { load: MuscleLoadDTO; part: MusclePartId | null; onPart: (p: MusclePartId | null) => void; onClose: () => void }) {
  const { data } = useFocus(load.muscle);
  const view = PART_SHAPES[load.muscle];
  if (!view) return null;
  const part = chosenPart && muscleOfPart(chosenPart) === load.muscle ? chosenPart : null;
  const of = (p: MusclePartId) => data?.parts.find((x) => x.part === p);
  const chosen = part ? of(part) : null;
  return (
    <div className="zoom-veil absolute inset-0 z-10 flex flex-col items-center justify-center rounded-2xl px-2" role="group" aria-label={`${load.label} ampliado, por partes`}>
      <div className="zoom-in w-full max-w-[340px]" style={{ transformOrigin: ZOOM_ORIGIN[load.muscle] ?? '50% 30%' }}>
        <div className="text-center text-[13px]"><b>{load.label}</b> <span className="text-ink2">· {view.note.toLowerCase()} · series en 7 días</span></div>
        <PartDiagram muscle={load.muscle} levelOf={(p) => of(p)?.level ?? 0} part={part} onPart={onPart} className="mt-2"
          caption={(p) => { const x = of(p); return x && x.sets > 0 ? `· ${setsText(x.sets)}` : undefined; }} />
        <p className="mt-3 min-h-[38px] text-center text-[12.5px] leading-snug text-ink2" aria-live="polite">
          {part && chosen
            ? <><b className="text-ink">{MUSCLE_PART_LABEL[part]}</b>: {setsText(chosen.sets)} {chosen.sets === 1 ? 'serie' : 'series'} en 7 días ({LEVEL_LABEL[chosen.level].toLowerCase()}). Abajo, sus ejercicios.</>
            : 'Toca una parte: verás lo que lleva y los ejercicios que más la trabajan.'}
        </p>
      </div>
      <button type="button" className="press vol-soft absolute left-1 top-1 flex min-h-11 items-center gap-1 rounded-full bg-surface px-3 text-[13px] font-semibold" onClick={onClose}>
        <span aria-hidden>←</span> Cuerpo entero
      </button>
    </div>
  );
}
