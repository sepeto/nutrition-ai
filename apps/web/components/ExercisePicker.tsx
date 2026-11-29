'use client';
// Selector de ejercicio del catálogo (paso 1 del panel «Añadir ejercicio», y el mismo en el editor de rutina):
// buscador (con el foco puesto solo en escritorio: en el móvil no se abre el teclado sin pedirlo; con lupa y botón de
// borrar), filtros visuales —«dónde» en cinco botones con icono y cuántos hay (el quinto, «Estirar»), y los 14 músculos como mini cuerpos con
// la zona en rojo, todos a la vista sin deslizar—, «lo que sueles hacer» arriba (GET /api/exercise/recent) con un atajo de un
// toque que añade la última cantidad, y cada ejercicio con su mini figura de músculos y, al lado, su movimiento en
// pequeño (dos posiciones que se alternan), que es además el botón de «cómo se hace». El catálogo viene guardado
// (`useCatalog`): mientras llega se ve un esqueleto con forma de lista y, si falla del todo, un reintento. Lo que no
// está en el catálogo se manda al chat, que es quien tiene criterio para estimar intensidad y músculos.
import { useState, type ReactNode } from 'react';
import { EQUIPMENT_LABEL, MUSCLE_LABEL, MUSCLE_PART_LABEL, MUSCLES, partsOf, type ExerciseAmount, type ExerciseDTO, type MuscleId, type MusclePartId, type RecentExerciseDTO } from '@nutrition/shared';
import { amountText, effortOf, exerciseLevels, filterExercises, PLACE_FILTERS, starterExercises, type PlaceFilter, shortName } from '@/lib/exerciseLogic';
import { useCatalog, useRecents } from '@/lib/useCatalog';
import { FocusMini } from './FocusBars';
import { InfoThumb, hasMove, hasSteps, musclesLine } from './ExerciseInfo';
import { MuscleMini } from './MuscleMap';

/** Icono de cada filtro de «dónde» (trazo, 24×24). */
const PLACE_ICON: Record<PlaceFilter, ReactNode> = {
  home: <><path d="M4 11.5 12 5l8 6.5" /><path d="M6.5 10v9h11v-9" /><path d="M10 19v-5h4v5" /></>,
  dumbbells: <><path d="M8 12h8" /><rect x="4.5" y="8" width="3.5" height="8" rx="1" /><rect x="16" y="8" width="3.5" height="8" rx="1" /><path d="M2.5 10.5v3M21.5 10.5v3" /></>,
  gym: <><path d="M3 9h18" /><path d="M5 6v6M19 6v6M8 7v4M16 7v4" /><path d="M7 20h10M9 20v-5h6v5" /></>,
  stretch: <><circle cx="8" cy="6" r="1.8" /><path d="M4 19h16" /><path d="M8.5 10 7 19" /><path d="M7 19h11" /><path d="M8.5 10l8 6.5" /></>,
  cardio: <><path d="M12 20s-7-4.4-7-9.4A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.6c0 5-7 9.4-7 9.4z" /><path d="M5.5 13h3l1.5-2.5 2 4.5 1.5-2h4" /></>,
};
/** Nombre corto de los músculos de nombre largo: van cinco por fila en el móvil. */
const MUSCLE_SHORT: Partial<Record<MuscleId, string>> = { abdominales: 'Abdomen' };
const TILE = 'grid min-w-0 justify-items-center rounded-xl border px-0.5 text-center font-semibold transition-colors';
// Lo elegido se marca con tinta, no con rojo: en esta pestaña el rojo es carga.
const tileTone = (on: boolean) => (on ? 'border-ink bg-surface2 text-ink shadow-[inset_0_0_0_1px_var(--ink)]' : 'border-line bg-surface text-ink2');

/** Deja escrito en el chat un mensaje para apuntar un ejercicio que no está en el catálogo (el chat lee su borrador al abrirse). */
function askChat(query: string) {
  try {
    sessionStorage.setItem('chat:borrador', query.trim() ? `He hecho ${query.trim()}: ` : 'He hecho ');
  } catch { /* almacenamiento bloqueado: se abre el chat sin texto */ }
}

function Row({ exercise, hint, part, quick, onPick, onQuick, onInfo }: {
  exercise: ExerciseDTO; hint?: string; part?: { muscle: MuscleId; part: MusclePartId } | null; quick?: ExerciseAmount | null; onPick: () => void; onQuick?: (a: ExerciseAmount) => void; onInfo: () => void;
}) {
  const animated = hasMove(exercise);
  return (
    <li className="row-lazy flex items-stretch gap-2 border-t border-grid first:border-t-0">
      {/* Primero el músculo en rojo y, a su lado, el movimiento en pequeño, que abre «cómo se hace». */}
      <button type="button" tabIndex={-1} aria-hidden="true" className="press grid flex-none place-items-center" onClick={onPick}><MuscleMini levels={exerciseLevels(exercise)} /></button>
      <button type="button" className="press grid min-h-11 flex-none place-items-center rounded-xl text-ink2" onClick={onInfo}
        aria-label={`${animated || hasSteps(exercise) ? 'Cómo se hace' : 'Qué trabaja'}: ${exercise.name}`}>
        <InfoThumb exercise={exercise} />
      </button>
      <button type="button" className="press flex min-h-[60px] min-w-0 flex-1 items-center rounded-xl py-1.5 text-left" onClick={onPick}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14.5px] font-semibold">{shortName(exercise)}</span>
          {hint ? <span className="block truncate text-[12.5px] text-muted first-letter:uppercase">{hint}</span>
            : exercise.focus?.length ? <FocusMini focus={exercise.focus} /> : <span className="block truncate text-[12.5px] text-muted first-letter:uppercase">{musclesLine(exercise)}</span>}
          {part && effortOf(exercise, part.muscle, part.part) && <span className="block truncate text-[12px] font-semibold text-ink">{effortOf(exercise, part.muscle, part.part)!.text}</span>}
          {!hint && <span className="block truncate text-[12px] text-muted">{exercise.warmup ? 'Calentamiento · se cuenta en segundos' : exercise.stretch ? 'Estiramiento · se cuenta en segundos' : exercise.kind === 'CARDIO' ? 'Cardio · minutos' : EQUIPMENT_LABEL[exercise.equipment]}</span>}
        </span>
      </button>
      {quick && onQuick && (
        <button type="button" className="my-auto inline-flex min-h-11 flex-none items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface2 px-3 text-[13px] font-bold tabular-nums"
          onClick={() => onQuick(quick)} aria-label={`Añadir ${exercise.name}, ${amountText(quick, exercise)} (lo último que hiciste)`}>
          <span aria-hidden className="text-accent">+</span>{amountText({ ...quick, weightKg: null }, exercise)}
        </button>
      )}
    </li>
  );
}

/** Hueco de carga con la forma de la lista que va a llegar. */
function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <ul className="card !py-1" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex min-h-[60px] items-center gap-3 border-t border-grid py-1.5 first:border-t-0">
          <span className="skel h-[46px] w-[42px] flex-none" />
          <span className="skel h-[40px] w-[54px] flex-none" />
          <span className="flex min-w-0 flex-1 flex-col gap-1.5"><span className="skel h-3.5" style={{ width: `${46 + ((i * 17) % 34)}%` }} /><span className="skel h-3 w-2/5" /></span>
        </li>
      ))}
    </ul>
  );
}

export function ExercisePicker({ initialMuscle = null, initialPart = null, onPick, onQuick, onInfo }: {
  initialMuscle?: MuscleId | null;
  /** Parte del músculo con la que abre (viene de la tarjeta del músculo). */
  initialPart?: MusclePartId | null;
  onPick: (e: ExerciseDTO, recent?: RecentExerciseDTO) => void;
  /** Atajo de un toque: añadir el ejercicio con esa cantidad (la última), sin pasar por el paso de cantidades. */
  onQuick?: (e: ExerciseDTO, amount: ExerciseAmount) => void;
  onInfo: (e: ExerciseDTO) => void;
}) {
  const { catalog, failed, retry } = useCatalog();
  const recents = useRecents();
  const [query, setQuery] = useState('');
  const [place, setPlace] = useState<PlaceFilter | null>(null);
  const [muscle, setMuscleOnly] = useState<MuscleId | null>(initialMuscle);
  const [part, setPart] = useState<MusclePartId | null>(initialPart);
  const setMuscle = (m: MuscleId | null) => { setMuscleOnly(m); setPart(null); }; // la parte es de un músculo: al cambiarlo, se suelta
  // En pantallas táctiles enfocar el buscador abre el teclado y tapa media lista: solo en escritorio.
  const [touch] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches);
  const filtering = Boolean(query.trim() || place || muscle);
  // Cuántos ejercicios hay en cada «dónde» con el resto de filtros puestos: el número del botón dice lo que vas a encontrar.
  const counts = catalog ? Object.fromEntries(PLACE_FILTERS.map((f) => [f.id, filterExercises(catalog, { query, place: f.id, muscle, part }).length])) as Record<PlaceFilter, number> : null;
  const list = catalog ? filterExercises(catalog, { query, place, muscle, part }) : [];
  const recentOf = (e: ExerciseDTO) => recents.find((r) => r.exercise.id === e.id);
  const starters = catalog && !filtering && recents.length === 0 ? starterExercises(catalog) : [];
  const quickProps = (e: ExerciseDTO, r: RecentExerciseDTO | undefined) => ({ quick: r?.last ?? null, onQuick: onQuick ? (a: ExerciseAmount) => onQuick(e, a) : undefined });

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
        <input {...(touch ? {} : { 'data-autofocus': true })} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" className="field h-12 w-full !rounded-2xl !pl-11 !pr-11 text-[16px]" placeholder="Buscar: flexiones, bici, press…"
          value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar ejercicio en el catálogo" />
        {query && (
          <button type="button" className="absolute right-0 top-0 grid h-12 w-11 place-items-center text-muted" onClick={() => setQuery('')} aria-label="Borrar la búsqueda">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-surface2 text-[13px] font-bold" aria-hidden>✕</span>
          </button>
        )}
      </div>
      <div className="grid grid-cols-5 gap-1" role="group" aria-label="Filtrar por dónde o con qué">
        {PLACE_FILTERS.map((f) => (
          <button key={f.id} type="button" className={`${TILE} min-h-[68px] content-center gap-0.5 text-[11px] tracking-tight ${tileTone(place === f.id)} ${counts && counts[f.id] === 0 && place !== f.id ? 'opacity-50' : ''}`} aria-pressed={place === f.id}
            aria-label={`${f.label}${counts ? `, ${counts[f.id]} ejercicios` : ''}`} onClick={() => setPlace(place === f.id ? null : f.id)}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className={`h-6 w-6 ${place === f.id ? 'text-move' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{PLACE_ICON[f.id]}</svg>
            <span className="max-w-full truncate leading-tight">{f.label}</span>
            {counts && <span className="text-[11px] font-normal leading-none text-muted tabular-nums">{counts[f.id]}</span>}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-1" role="group" aria-label="Filtrar por músculo">
        <button type="button" className={`${TILE} min-h-[56px] content-end gap-0.5 pb-1 pt-1 text-[11px] ${tileTone(muscle === null)}`} aria-pressed={muscle === null} aria-label="Todos los músculos" onClick={() => setMuscle(null)}>
          <MuscleMini levels={{}} height={32} />
          <span className="whitespace-nowrap leading-tight">Todos</span>
        </button>
        {MUSCLES.map((m) => (
          <button key={m} type="button" className={`${TILE} min-h-[56px] content-end gap-0.5 pb-1 pt-1 text-[11px] ${tileTone(muscle === m)}`} aria-pressed={muscle === m} aria-label={MUSCLE_LABEL[m]} title={MUSCLE_LABEL[m]}
            onClick={() => setMuscle(muscle === m ? null : m)}>
            <MuscleMini levels={{ [m]: 3 }} height={32} />
            <span className="whitespace-nowrap leading-tight">{MUSCLE_SHORT[m] ?? MUSCLE_LABEL[m]}</span>
          </button>
        ))}
      </div>

      {muscle && partsOf(muscle).length > 0 && (
        <div className="pop -mt-1 flex flex-wrap gap-1.5" role="group" aria-label={`Parte de ${MUSCLE_LABEL[muscle].toLowerCase()}`}>
          {[null, ...partsOf(muscle)].map((p) => (
            <button key={p ?? 'all'} type="button" aria-pressed={part === p} onClick={() => setPart(p)}
              className={`press min-h-11 rounded-full border px-3.5 text-[13px] font-semibold ${tileTone(part === p)}`}>
              {p ? MUSCLE_PART_LABEL[p] : 'Todas las partes'}
            </button>
          ))}
        </div>
      )}
      {failed && (
        <div className="card flex items-center gap-3 text-[13.5px]" role="alert">
          <p className="min-w-0 flex-1 text-ink2">No pudimos cargar los ejercicios.</p>
          <button type="button" className="btn-lg flex-none" onClick={retry}>Reintentar</button>
        </div>
      )}
      {!catalog && !failed && (
        <div role="status" aria-label={query.trim() ? `Buscando ${query.trim()}` : 'Cargando los ejercicios'}>
          <div className="section !mx-0 !mt-0 mb-1 !normal-case !tracking-normal">{query.trim() ? `Buscando «${query.trim()}»…` : 'Cargando los ejercicios…'}</div>
          <ListSkeleton />
        </div>
      )}

      {catalog && !filtering && recents.length > 0 && (
        <section aria-label="Lo que sueles hacer">
          <div className="section !mx-0 !mt-0 mb-1">Lo que sueles hacer</div>
          <ul className="card !py-1">
            {recents.slice(0, 5).map((r) => (
              <Row key={r.exercise.id} exercise={r.exercise} hint={r.times > 1 ? `Hecho ${r.times} veces` : 'Hecho 1 vez'}
                {...quickProps(r.exercise, r)} onPick={() => onPick(r.exercise, r)} onInfo={() => onInfo(r.exercise)} />
            ))}
          </ul>
        </section>
      )}
      {starters.length > 0 && (
        <section aria-label="Para empezar">
          <div className="section !mx-0 !mt-0 mb-1">Para empezar</div>
          <ul className="card !py-1">
            {starters.map((e) => <Row key={e.id} exercise={e} onPick={() => onPick(e)} onInfo={() => onInfo(e)} />)}
          </ul>
        </section>
      )}

      {catalog && (
        <section aria-label="Catálogo de ejercicios">
          <div className="section !mx-0 !mt-0 mb-1" aria-live="polite">
            {filtering ? `${list.length} ${list.length === 1 ? 'ejercicio' : 'ejercicios'}${muscle ? ` para ${MUSCLE_LABEL[muscle].toLowerCase()}${part ? ` · ${MUSCLE_PART_LABEL[part].toLowerCase()}` : ''}` : ''}` : 'Todos los ejercicios'}
          </div>
          {list.length > 0 && (
            <ul className="card !py-1">
              {list.map((e) => <Row key={e.id} exercise={e} part={muscle && part ? { muscle, part } : null} {...quickProps(e, recentOf(e))} onPick={() => onPick(e, recentOf(e))} onInfo={() => onInfo(e)} />)}
            </ul>
          )}
          <div className="card mt-2 text-[13.5px] text-ink2">
            <b className="text-ink">{list.length === 0 ? 'No hay ninguno así en el catálogo.' : '¿No lo encuentras?'}</b>{' '}
            Díselo al chat con tus palabras y lo apunta él, estimando la intensidad y los músculos.
            <a href="#chat" className="btn-lg mt-2 w-full" onClick={() => askChat(query)}>Decírselo al chat</a>
          </div>
        </section>
      )}
    </div>
  );
}
