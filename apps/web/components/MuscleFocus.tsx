'use client';
// Del músculo tocado a sus mejores ejercicios. `MuscleFocusCard` va debajo del cuerpo: cuándo se trabajó por última vez
// y los tres ejercicios más interesantes, cada uno con su «cómo se hace» y un botón que lo apunta de un toque con la
// última cantidad (o abre las cantidades si nunca se ha hecho). `MuscleSheet` es la ficha completa detrás de «Ver todo
// sobre este músculo»: carga frente a la zona orientativa y los mejores ejercicios por sitio. El orden y el motivo
// vienen de GET /api/exercise/muscle/:id; aquí solo se pinta.
import { useState } from 'react';
import useSWR from 'swr';
import type { ExerciseAmount, ExerciseDTO, MuscleFocusDTO, MuscleLoadDTO, MuscleSuggestionDTO, WeeklyExerciseDTO } from '@nutrition/shared';
import { fetcher } from '@/lib/api';
import { FOCUS_CARD_COUNT, FOCUS_SHEET_COUNT, PERIOD_WHEN, PLACE_FILTERS, REASON_LABEL, amountText, filterExercises, lastWorkedText, loadText, placeLabel, setsText, suggestionsIn, weekBarScale, type PlaceFilter } from '@/lib/exerciseLogic';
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

const useFocus = (muscle: string) => useSWR<MuscleFocusDTO>(`/api/exercise/muscle/${muscle}`, fetcher, { keepPreviousData: false, errorRetryCount: 2 });

function Rows({ list, actions }: { list: MuscleSuggestionDTO[]; actions: MuscleFocusActions }) {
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
        return (
          <li key={s.exercise.id} className="flex items-center gap-2 border-t border-grid first:border-t-0">
            <button type="button" className="grid h-11 w-9 flex-none place-items-center" onClick={() => actions.onInfo(s.exercise)}
              aria-label={`${animated ? 'Cómo se hace' : 'Qué trabaja'}: ${s.exercise.name}`}>
              <InfoIcon animated={animated} size={28} />
            </button>
            <span className="min-w-0 flex-1 py-1.5">
              <span className="block truncate text-[14px] font-semibold">{s.exercise.name}</span>
              <span className="block truncate text-[12px] text-ink2">{placeLabel(s.exercise)} · <span className="font-semibold text-ink">{REASON_LABEL[s.reason]}</span></span>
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

/** Tarjeta de debajo del cuerpo: última vez, los tres mejores ejercicios y los dos enlaces. */
export function MuscleFocusCard({ load, actions, onMore }: { load: MuscleLoadDTO; actions: MuscleFocusActions; onMore: () => void }) {
  const { data, error, mutate } = useFocus(load.muscle);
  const total = useTotal(load.muscle);
  const name = load.label.toLowerCase();
  return (
    <section className="mt-2 rounded-2xl border border-line px-3 py-2" aria-label={`Mejores ejercicios para ${name}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[14px] font-bold">Mejores ejercicios para {name}</h3>
        <span className="min-h-[18px] flex-none text-[12px] text-ink2">{data ? lastWorkedText(data.daysSince) : ''}</span>
      </div>
      {error && !data ? <Failed retry={() => void mutate()} />
        : !data ? <RowsSkeleton rows={FOCUS_CARD_COUNT} />
          : data.suggestions.length === 0 ? <p className="py-2 text-[13px] text-ink2">Ningún ejercicio del catálogo lo trabaja como principal.</p>
            : <Rows list={data.suggestions.slice(0, FOCUS_CARD_COUNT)} actions={actions} />}
      <div className="mt-1 flex flex-col gap-2 border-t border-grid pt-2 sm:flex-row">
        <button type="button" className="btn-lg min-w-0 flex-1" onClick={actions.onAll}>
          <span className="truncate">Ver {total === null ? 'todos los' : `los ${total}`} ejercicios →</span>
        </button>
        <button type="button" className="btn-lg min-w-0 flex-1" onClick={onMore}><span className="truncate">Ver todo sobre este músculo</span></button>
      </div>
    </section>
  );
}

/** Ficha del músculo: carga del periodo frente a la zona orientativa, última vez y los mejores ejercicios por sitio. */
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
          {[{ id: null, label: 'Todos' }, ...PLACE_FILTERS].map((f) => (
            <button key={f.id ?? 'all'} type="button" aria-pressed={place === f.id} onClick={() => setPlace(f.id)}
              className={`min-h-11 flex-none rounded-full px-3.5 text-[13px] font-semibold ${place === f.id ? 'bg-accent text-accent-ink' : 'bg-surface2 text-ink2'}`}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="card !py-1">
          {error && !data ? <Failed retry={() => void mutate()} />
            : !data ? <RowsSkeleton rows={FOCUS_SHEET_COUNT} />
              : list.length === 0 ? <p className="py-3 text-[13px] text-ink2">No hay ninguno así en el catálogo que lo trabaje como principal.</p>
                : <Rows list={list.slice(0, FOCUS_SHEET_COUNT)} actions={actions} />}
        </div>
        <button type="button" className="btn-lg w-full" onClick={actions.onAll}>
          <span className="truncate">Ver {total === null ? 'todos los' : `los ${total}`} ejercicios en el buscador →</span>
        </button>
      </div>
    </Sheet>
  );
}
