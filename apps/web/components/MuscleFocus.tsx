'use client';
// Del músculo tocado a sus mejores ejercicios. `MuscleFocusCard` va debajo del cuerpo: cuándo se trabajó por última vez,
// sus PARTES (dibujo ampliado y botones: al elegir una, la lista se queda con lo que la trabaja), y dos pestañas,
// «Fortalecer» y «Estirar», con los tres ejercicios más interesantes. Cada uno lleva su «cómo se hace» y un botón que lo
// apunta de un toque con la última cantidad (o abre las cantidades si nunca se ha hecho). `MuscleSheet` es la ficha
// completa detrás de «Ver todo sobre este músculo». El orden, el motivo y las series por parte vienen de
// GET /api/exercise/muscle/:id; aquí solo se pinta y se filtra.
import { useState } from 'react';
import useSWR from 'swr';
import { MUSCLE_PART_LABEL, partsOf, type ExerciseAmount, type ExerciseDTO, type MuscleFocusDTO, type MuscleLoadDTO, type MusclePartId, type MusclePartLoadDTO, type MuscleSuggestionDTO, type WeeklyExerciseDTO } from '@nutrition/shared';
import { fetcher } from '@/lib/api';
import { FOCUS_CARD_COUNT, FOCUS_SHEET_COUNT, PERIOD_WHEN, PLACE_FILTERS, amountText, filterExercises, lastWorkedText, loadText, placeLabel, setsText, shortName, stretchLead, stretchesOfPart, NECK_NOTE, suggestionWhy, suggestionsIn, suggestionsOfPart, weekBarScale, LEVEL_LABEL, type PlaceFilter } from '@/lib/exerciseLogic';
import { PART_SHAPES, PART_VIEW } from '@/lib/partShapes';
import { useCatalog } from '@/lib/useCatalog';
import { InfoIcon, hasMove } from './ExerciseInfo';
import { LevelDot } from './MuscleMap';
import { Sheet } from './Sheet';

export interface MuscleFocusActions {
  /** Apuntar de un toque con esa cantidad (la última que hizo). */
  onQuick: (e: ExerciseDTO, amount: ExerciseAmount) => Promise<void>;
  /** Elegirlo y pasar a las cantidades (no hay «última vez»). */
  onPick: (e: ExerciseDTO) => void;
  onInfo: (e: ExerciseDTO) => void;
  /** Abrir el buscador filtrado por este músculo. */
  onAll: () => void;
}

/** Lo que se sabe de un músculo tocado. Con `null` no pide nada. La tarjeta, la ficha y la etiqueta comparten la petición. */
export const useFocus = (muscle: string | null) => useSWR<MuscleFocusDTO>(muscle ? `/api/exercise/muscle/${muscle}` : null, fetcher, { keepPreviousData: false, errorRetryCount: 2 });

const FILL = ['var(--m0)', 'var(--m1)', 'var(--m2)', 'var(--m3)'] as const;

function Rows({ list, muscle, actions, hideWhy = false }: { list: MuscleSuggestionDTO[]; muscle: MuscleLoadDTO['muscle']; actions: MuscleFocusActions; hideWhy?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const quick = async (s: MuscleSuggestionDTO) => {
    if (busy || !s.last) return;
    setBusy(s.exercise.id);
    try { await actions.onQuick(s.exercise, s.last); } finally { setBusy(null); }
  };
  return (
    <ul>
      {list.map((s) => {
        const animated = hasMove(s.exercise);
        // Con una parte elegida, repetir «Parte: …» en cada fila sobra: solo se dice si es de los que ya haces.
        const why = hideWhy ? (s.reason === 'usual' ? suggestionWhy(s, muscle) : '') : suggestionWhy(s, muscle);
        return (
          <li key={s.exercise.id} className="flex items-center gap-2 border-t border-grid first:border-t-0">
            <button type="button" className="-ml-1.5 grid h-11 w-11 flex-none place-items-center" onClick={() => actions.onInfo(s.exercise)}
              aria-label={`${animated ? 'Cómo se hace' : 'Qué trabaja'}: ${s.exercise.name}`}>
              <InfoIcon animated={animated} size={28} />
            </button>
            <span className="min-w-0 flex-1 py-1.5">
              <span className="line-clamp-2 text-[14px] font-semibold leading-snug">{shortName(s.exercise)}</span>
              <span className="block truncate text-[12px] text-ink2">{placeLabel(s.exercise)}{why && <> · <span className="font-semibold text-ink">{why}</span></>}</span>
            </span>
            {s.last ? (
              <button type="button" disabled={busy !== null} onClick={() => void quick(s)}
                className="inline-flex min-h-11 flex-none items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface2 px-3 text-[13px] font-bold tabular-nums disabled:opacity-60"
                aria-label={`Añadir ${s.exercise.name}, ${amountText(s.last, s.exercise)} (lo último que hiciste)`}>
                <span aria-hidden className="text-accent">+</span>{busy === s.exercise.id ? 'Añadiendo…' : amountText({ ...s.last, weightKg: null }, s.exercise)}
              </button>
            ) : (
              <button type="button" onClick={() => actions.onPick(s.exercise)}
                className="inline-flex min-h-11 flex-none items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface2 px-3 text-[13px] font-bold"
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
function PartPicker({ muscle, parts, part, onPart, counts }: { muscle: MuscleLoadDTO['muscle']; parts: MusclePartLoadDTO[] | null; part: MusclePartId | null; onPart: (p: MusclePartId | null) => void; counts: boolean }) {
  const view = PART_SHAPES[muscle];
  const levelOf = (p: MusclePartId) => parts?.find((x) => x.part === p)?.level ?? 0;
  const chip = (on: boolean) => `flex min-h-11 min-w-0 items-center gap-1.5 rounded-full border px-3 text-left text-[13px] font-semibold ${on ? 'border-ink bg-surface2 text-ink shadow-[inset_0_0_0_1px_var(--ink)]' : 'border-line bg-surface text-ink2'}`;
  const half = parts?.some((p) => !Number.isInteger(p.sets));
  return (
    <div className="mt-1 border-t border-grid pt-2">
      <div className="text-[12.5px] font-bold">Sus partes <span className="font-normal text-ink2">· {counts ? 'series en los últimos 7 días' : 'elige cuál estirar'}</span></div>
      {view && (
        <>
          <svg viewBox={`0 0 ${PART_VIEW.width} ${PART_VIEW.height}`} className="mx-auto mt-1 block h-auto w-full max-w-[300px]" aria-hidden="true">
            {view.extras?.map((x) => x.d && <path key={x.d} d={x.d} fill="var(--body)" />)}
            {view.shapes.map((s) => (
              <path key={s.d} d={s.d} fill={FILL[levelOf(s.part)]} stroke={part === s.part ? 'var(--ink)' : 'var(--axis)'} strokeWidth={part === s.part ? 2.2 : 1}
                strokeDasharray={part !== s.part && levelOf(s.part) === 0 ? '3 2' : undefined}
                strokeLinejoin="round" style={{ cursor: 'pointer' }} onClick={() => onPart(part === s.part ? null : s.part)} />
            ))}
            {view.shapes.map((s) => s.label && (
              <text key={`t${s.d}`} x={s.label[0]} y={s.label[1]} textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--ink)" pointerEvents="none"
                style={{ paintOrder: 'stroke', stroke: 'var(--surface)', strokeWidth: 2.5, strokeLinejoin: 'round' }}>{MUSCLE_PART_LABEL[s.part]}</text>
            ))}
            {view.extras?.map((x) => x.text && x.at && <text key={x.text} x={x.at[0]} y={x.at[1]} textAnchor="middle" fontSize="9" fontWeight="600" fill="var(--ink2)">{x.text}</text>)}
          </svg>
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
            <button key={id} type="button" className={chip(on)} aria-pressed={on} onClick={() => onPart(on ? null : id)}
              aria-label={p ? `${MUSCLE_PART_LABEL[id]}: ${setsText(p.sets)} series en 7 días, ${LEVEL_LABEL[p.level].toLowerCase()}` : MUSCLE_PART_LABEL[id]}>
              {on ? <span aria-hidden className="w-3 flex-none text-center">✓</span> : <LevelDot level={p?.level ?? 0} />}
              <span className="min-w-0 flex-1 truncate">{MUSCLE_PART_LABEL[id]}</span>
              {counts && <span className="flex-none font-normal tabular-nums text-ink2">{p ? `${setsText(p.sets)} ${p.sets === 1 ? 'serie' : 'series'}` : '…'}</span>}
            </button>
          );
        })}
      </div>
      {half && counts && <p className="mt-1 text-[11.5px] text-muted">Media serie: un ejercicio en el que esa parte solo ayuda.</p>}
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
export function MuscleFocusCard({ load, actions, onMore }: { load: MuscleLoadDTO; actions: MuscleFocusActions; onMore: () => void }) {
  const { data, error, mutate } = useFocus(load.muscle);
  const total = useTotal(load.muscle);
  const [part, setPart] = useState<MusclePartId | null>(null);
  const [mode, setMode] = useState<Mode>('train');
  const name = load.label.toLowerCase();
  const hasParts = partsOf(load.muscle).length > 0;
  const stretch = data ? stretchesOfPart(data.stretches, part, load.muscle) : { list: [], whole: false };
  const list = !data ? [] : mode === 'stretch' ? stretch.list : suggestionsOfPart(data.suggestions, part, load.muscle);
  const partName = part ? MUSCLE_PART_LABEL[part].toLowerCase() : null;
  return (
    <section id="muscle-focus" className="mt-2 scroll-mt-3 rounded-2xl border border-line px-3 py-2" aria-label={`Ejercicios para ${name}`}>
      <h3 className="text-[14px] font-bold">{mode === 'stretch' ? 'Para estirar' : 'Para fortalecer'}: {name}</h3>
      <p className="min-h-[18px] text-[12px] text-ink2">{data && mode === 'train' ? lastWorkedText(data.daysSince) : ''}</p>
      {hasParts && <PartPicker muscle={load.muscle} parts={data?.parts ?? null} part={part} onPart={setPart} counts={mode === 'train'} />}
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
              : <Rows list={list.slice(0, part ? FOCUS_SHEET_COUNT : FOCUS_CARD_COUNT)} muscle={load.muscle} actions={actions} hideWhy={part !== null && mode === 'train'} />}
        {mode === 'stretch' && list.length > 0 && <p className="pb-1 text-[12px] text-muted">{STRETCH_NOTE}</p>}
        {mode === 'train' && load.muscle === 'cuello' && list.length > 0 && <p className="pb-1 text-[12px] text-muted">{NECK_NOTE}</p>}
      </div>
      <div className="mt-1 flex flex-col gap-2 border-t border-grid pt-2 sm:flex-row">
        <button type="button" className="btn-lg min-w-0 flex-1" onClick={actions.onAll}>
          <span className="truncate">Ver {total === null ? 'todos los' : `los ${total}`} ejercicios en el buscador →</span>
        </button>
        <button type="button" className="btn-lg min-w-0 flex-1" onClick={onMore}><span className="truncate">Ver todo sobre este músculo</span></button>
      </div>
    </section>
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
        <button type="button" className="btn-lg w-full" onClick={actions.onAll}>
          <span className="truncate">Ver {total === null ? 'todos los' : `los ${total}`} ejercicios en el buscador →</span>
        </button>
      </div>
    </Sheet>
  );
}
