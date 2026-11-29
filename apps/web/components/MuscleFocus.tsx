'use client';
// Del músculo tocado a sus mejores ejercicios. `MuscleFocusCard` es lo único que va debajo del cuerpo: qué músculo es y
// cuánto lleva, sus PARTES en una fila (al elegir una, la lista se queda con lo que la trabaja), y dos pestañas,
// «Fortalecer» y «Estirar», con los ejercicios más interesantes. Cada uno lleva su «cómo se hace» y un botón que lo
// apunta de un toque con la última cantidad (o abre las cantidades si nunca se ha hecho). `MuscleSheet` es la ficha
// completa detrás de «Ver todo sobre este músculo». El orden, el motivo y las series por parte vienen de
// GET /api/exercise/muscle/:id; aquí solo se pinta y se filtra.
import { useState } from 'react';
import useSWR from 'swr';
import { MUSCLE_PART_LABEL, muscleOfPart, partsOf, type ExerciseAmount, type ExerciseDTO, type MuscleFocusDTO, type MuscleLoadDTO, type MusclePartId, type MusclePartLoadDTO, type MuscleSuggestionDTO, type WeeklyExerciseDTO } from '@nutrition/shared';
import { fetcher } from '@/lib/api';
import { STRETCH_NOTE, WARMUP_NOTE, FOCUS_CARD_COUNT, FOCUS_SHEET_COUNT, PERIOD_WHEN, PLACE_FILTERS, amountText, filterExercises, lastWorkedText, loadText, placeLabel, effortOf, setsText, shortName, stretchesOfPart, NECK_NOTE, suggestionWhy, suggestionsIn, suggestionsOfPart, weekBarScale, LEVEL_LABEL, type PlaceFilter } from '@/lib/exerciseLogic';
import { PART_INFO, PART_SHAPES } from '@/lib/partShapes';
import { useCatalog } from '@/lib/useCatalog';
import { InfoThumb, hasMove, hasSteps } from './ExerciseInfo';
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

function Rows({ list, muscle, actions, part = null }: { list: MuscleSuggestionDTO[]; muscle: MuscleLoadDTO['muscle']; actions: MuscleFocusActions; part?: MusclePartId | null }) {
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
        // Bajo el nombre, una sola cosa: que ya es de los tuyos o, si no, dónde se hace.
        const why = s.reason === 'usual' ? suggestionWhy(s, muscle) : '';
        return (
          <li key={s.exercise.id} className="row-in flex items-center gap-2 border-t border-grid first:border-t-0" style={{ ['--i' as string]: i }}>
            <button type="button" className="press grid min-h-11 flex-none place-items-center" onClick={() => actions.onInfo(s.exercise)}
              aria-label={`${animated || hasSteps(s.exercise) ? 'Cómo se hace' : 'Qué trabaja'}: ${s.exercise.name}`}>
              <InfoThumb exercise={s.exercise} size={28} />
            </button>
            <span className="min-w-0 flex-1 py-2">
              <span className="line-clamp-2 text-[14px] font-semibold leading-snug">{shortName(s.exercise)}</span>
              {s.exercise.stretch && s.exercise.howTo?.[0] ? <span className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-ink2">{s.exercise.howTo[0]}</span> : (
              <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-ink2">
                {effort && part && (
                  <span className="block h-1.5 w-10 flex-none overflow-hidden rounded-full bg-surface2" aria-hidden="true">
                    <i className="bar-grow block h-full rounded-full" style={{ width: `${effort.share}%`, background: FILL[effort.level], ['--i' as string]: i }} />
                  </span>
                )}
                {/* Con una parte elegida, lo que importa es cuánto le dedica; sin ella, dónde se hace (o que ya es de los tuyos). */}
                <span className="truncate">{effort && part ? effort.text : why || placeLabel(s.exercise)}</span>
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

type Mode = 'warmup' | 'train' | 'stretch';
const MODES: { id: Mode; label: string }[] = [{ id: 'warmup', label: 'Calentar' }, { id: 'train', label: 'Fortalecer' }, { id: 'stretch', label: 'Estirar' }];

/** Pista de debajo del cuerpo cuando no hay ningún músculo tocado. */
export const MuscleHint = () => (
  <div className="mt-2 flex min-h-[52px] items-center rounded-2xl bg-surface2 px-3 py-1 text-[13px] text-ink2" aria-live="polite">Toca un músculo para ver cuánto lo has trabajado y sus mejores ejercicios.</div>
);

/**
 * Lo único que hay debajo del cuerpo al tocar un músculo, de arriba abajo: qué es y cuánto lleva (una línea), sus
 * partes en una fila (si las tiene), «Fortalecer / Estirar» y la lista de ejercicios de lo elegido. Al elegir una parte
 * (aquí o sobre el cuerpo) cambian el título, la línea y la lista; nada más. Nada salta: la lista reserva su alto.
 */
export function MuscleFocusCard({ load, loadLine, actions, onMore, part: chosenPart, onPart: setPart }: { load: MuscleLoadDTO; loadLine: string; actions: MuscleFocusActions; onMore: () => void; part: MusclePartId | null; onPart: (p: MusclePartId | null) => void }) {
  const { data, error, mutate } = useFocus(load.muscle);
  const part = chosenPart && muscleOfPart(chosenPart) === load.muscle ? chosenPart : null; // una parte de otro músculo no cuenta
  const [mode, setMode] = useState<Mode>('train');
  const name = load.label.toLowerCase();
  const ids = partsOf(load.muscle);
  // Calentar y estirar comparten regla: los de la parte elegida y, si no tiene propios, los del músculo entero.
  const stretch = data ? stretchesOfPart(mode === 'warmup' ? data.warmups ?? [] : data.stretches, part, load.muscle) : { list: [], whole: false };
  const list = !data ? [] : mode !== 'train' ? stretch.list : suggestionsOfPart(data.suggestions, part, load.muscle, part ? data.partOrder?.[part] : undefined);
  const chosen = part ? data?.parts.find((x) => x.part === part) : null;
  const chip = (on: boolean) => `press flex min-h-11 min-w-0 items-center justify-center rounded-full border px-1 text-[13px] font-semibold ${on ? 'border-ink bg-ink text-surface' : 'border-line bg-surface text-ink2'}`;
  const tab = (on: boolean) => `min-h-11 px-1 text-[13.5px] font-semibold ${on ? 'text-ink shadow-[inset_0_-2px_0_var(--ink)]' : 'text-ink2'}`;
  return (
    <section id="muscle-focus" className="vol-soft row-in mt-2 scroll-mt-3 rounded-2xl border border-line bg-surface px-3 pb-1 pt-2.5" aria-label={`Ejercicios para ${name}`}>
      <div className="flex items-center gap-2">
        <LevelDot level={chosen ? chosen.level : load.level} />
        <h3 className="min-w-0 flex-1 truncate text-[16px] font-bold">{load.label}{part && <span className="font-semibold text-ink2"> · {MUSCLE_PART_LABEL[part].toLowerCase()}</span>}</h3>
      </div>
      <p className="min-h-[18px] text-[12.5px] text-ink2 first-letter:uppercase" aria-live="polite">
        {part
          ? chosen ? `${setsText(chosen.sets)} ${chosen.sets === 1 ? 'serie' : 'series'} en 7 días` : ''
          : <>{loadLine}{data && data.daysSince != null && data.daysSince !== 0 ? ` · ${lastWorkedText(data.daysSince).replace(/\.$/, '').toLowerCase()}` : ''}</>}
      </p>
      {ids.length > 0 && (
        <>
          <div className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${ids.length > 3 ? 3 : ids.length + 1}, minmax(0, 1fr))` }} role="group" aria-label="Parte del músculo">
            <button type="button" className={chip(part === null)} aria-pressed={part === null} onClick={() => setPart(null)}>Todo</button>
            {ids.map((id) => {
              const p = data?.parts.find((x) => x.part === id);
              const on = part === id;
              return (
                <button key={id} type="button" className={chip(on)} aria-pressed={on} onClick={() => setPart(on ? null : id)}
                  aria-label={p ? `${MUSCLE_PART_LABEL[id]}: ${setsText(p.sets)} series en 7 días, ${LEVEL_LABEL[p.level].toLowerCase()}` : MUSCLE_PART_LABEL[id]}>
                  <span className="truncate">{MUSCLE_PART_LABEL[id]}</span>
                </button>
              );
            })}
          </div>
          {part && <p key={part} className="pop mt-2 text-[12.5px] leading-snug text-ink2">{PART_INFO[part]}</p>}
        </>
      )}
      <div className="mt-1 flex gap-5 border-b border-grid" role="group" aria-label="Qué quieres hacer con este músculo">
        {MODES.map((m) => <button key={m.id} type="button" className={tab(mode === m.id)} aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>{m.label}</button>)}
      </div>
      <div className="min-h-[164px]">
        {data && mode !== 'train' && part && list.length > 0 && stretch.whole && <p className="pt-2 text-[12px] text-ink2">No hay ninguno solo para esta parte: estos son de todo el músculo.</p>}
        {error && !data ? <Failed retry={() => void mutate()} />
          : !data ? <RowsSkeleton rows={FOCUS_CARD_COUNT} />
            : list.length === 0 ? <p className="py-3 text-[13px] text-ink2">{part ? 'Ningún ejercicio del catálogo para esta parte.' : mode === 'stretch' ? 'Ningún estiramiento del catálogo para este músculo.' : mode === 'warmup' ? 'Ningún calentamiento del catálogo para este músculo.' : 'Ningún ejercicio del catálogo lo trabaja como principal.'}</p>
              : <Rows list={list.slice(0, part ? FOCUS_SHEET_COUNT : FOCUS_CARD_COUNT)} muscle={load.muscle} actions={actions} part={mode === 'train' ? part : null} key={`${mode}-${part ?? 'todo'}`} />}
        {mode === 'stretch' && list.length > 0 && <p className="pb-1 text-[12px] text-muted">{STRETCH_NOTE}</p>}
        {mode === 'warmup' && list.length > 0 && <p className="pb-1 text-[12px] text-muted">{WARMUP_NOTE}</p>}
        {mode === 'train' && load.muscle === 'cuello' && list.length > 0 && <p className="pb-1 text-[12px] text-muted">{NECK_NOTE}</p>}
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-grid text-[13px] font-semibold">
        <button type="button" className="press min-h-11 min-w-0 truncate text-accent" onClick={() => actions.onAll(mode === 'train' ? part : null)}>
          {part && mode === 'train' ? 'Ver todos los de esta parte →' : 'Ver todos los ejercicios →'}
        </button>
        <button type="button" className="press min-h-11 flex-none text-ink2" onClick={onMore}>Más detalle</button>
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
