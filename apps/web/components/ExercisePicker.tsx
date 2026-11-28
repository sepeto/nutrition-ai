'use client';
// Selector de ejercicio del catálogo (paso 1 del panel «Añadir ejercicio», y el mismo en el editor de rutina):
// buscador (con el foco puesto solo en escritorio: en el móvil no se abre el teclado sin pedirlo), filtros rápidos por
// material y por músculo en filas de chips, «lo que sueles hacer» arriba (GET /api/exercise/recent) con un atajo de un
// toque que añade la última cantidad, y cada ejercicio con su mini figura de músculos. El catálogo viene guardado
// (`useCatalog`): mientras llega se ve un esqueleto con forma de lista y, si falla del todo, un reintento. Lo que no
// está en el catálogo se manda al chat, que es quien tiene criterio para estimar intensidad y músculos.
import { useState } from 'react';
import { EQUIPMENT_LABEL, MUSCLE_LABEL, MUSCLES, type ExerciseAmount, type ExerciseDTO, type MuscleId, type RecentExerciseDTO } from '@nutrition/shared';
import { amountText, exerciseLevels, filterExercises, PLACE_FILTERS, starterExercises, type PlaceFilter } from '@/lib/exerciseLogic';
import { useCatalog, useRecents } from '@/lib/useCatalog';
import { InfoIcon, hasMove, musclesLine } from './ExerciseInfo';
import { MuscleMini } from './MuscleMap';

/** Deja escrito en el chat un mensaje para apuntar un ejercicio que no está en el catálogo (el chat lee su borrador al abrirse). */
function askChat(query: string) {
  try {
    sessionStorage.setItem('chat:borrador', query.trim() ? `He hecho ${query.trim()}: ` : 'He hecho ');
  } catch { /* almacenamiento bloqueado: se abre el chat sin texto */ }
}

function Row({ exercise, hint, quick, onPick, onQuick, onInfo }: {
  exercise: ExerciseDTO; hint?: string; quick?: ExerciseAmount | null; onPick: () => void; onQuick?: (a: ExerciseAmount) => void; onInfo: () => void;
}) {
  const animated = hasMove(exercise);
  return (
    <li className="flex items-stretch gap-1 border-t border-grid first:border-t-0">
      <button type="button" className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 rounded-xl py-1.5 text-left" onClick={onPick}>
        <MuscleMini levels={exerciseLevels(exercise)} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14.5px] font-semibold">{exercise.name}</span>
          <span className="block truncate text-[12.5px] text-muted first-letter:uppercase">{hint ?? musclesLine(exercise)}</span>
          {!hint && <span className="block truncate text-[12px] text-muted">{exercise.kind === 'CARDIO' ? 'Cardio · minutos' : EQUIPMENT_LABEL[exercise.equipment]}</span>}
        </span>
      </button>
      {quick && onQuick && (
        <button type="button" className="my-auto inline-flex min-h-11 flex-none items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface2 px-3 text-[13px] font-bold tabular-nums"
          onClick={() => onQuick(quick)} aria-label={`Añadir ${exercise.name}, ${amountText(quick, exercise)} (lo último que hiciste)`}>
          <span aria-hidden className="text-accent">+</span>{amountText({ ...quick, weightKg: null }, exercise)}
        </button>
      )}
      <button type="button" className="grid w-11 flex-none place-items-center rounded-xl text-ink2" onClick={onInfo}
        aria-label={`${animated ? 'Cómo se hace' : 'Qué trabaja'}: ${exercise.name}`}>
        <InfoIcon animated={animated} />
      </button>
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
          <span className="flex min-w-0 flex-1 flex-col gap-1.5"><span className="skel h-3.5" style={{ width: `${46 + ((i * 17) % 34)}%` }} /><span className="skel h-3 w-2/5" /></span>
          <span className="skel h-8 w-8 flex-none !rounded-full" />
        </li>
      ))}
    </ul>
  );
}

export function ExercisePicker({ initialMuscle = null, onPick, onQuick, onInfo }: {
  initialMuscle?: MuscleId | null;
  onPick: (e: ExerciseDTO, recent?: RecentExerciseDTO) => void;
  /** Atajo de un toque: añadir el ejercicio con esa cantidad (la última), sin pasar por el paso de cantidades. */
  onQuick?: (e: ExerciseDTO, amount: ExerciseAmount) => void;
  onInfo: (e: ExerciseDTO) => void;
}) {
  const { catalog, failed, retry } = useCatalog();
  const recents = useRecents();
  const [query, setQuery] = useState('');
  const [place, setPlace] = useState<PlaceFilter | null>(null);
  const [muscle, setMuscle] = useState<MuscleId | null>(initialMuscle);
  // En pantallas táctiles enfocar el buscador abre el teclado y tapa media lista: solo en escritorio.
  const [touch] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches);
  const filtering = Boolean(query.trim() || place || muscle);
  const list = catalog ? filterExercises(catalog, { query, place, muscle }) : [];
  const recentOf = (e: ExerciseDTO) => recents.find((r) => r.exercise.id === e.id);
  const starters = catalog && !filtering && recents.length === 0 ? starterExercises(catalog) : [];
  const quickProps = (e: ExerciseDTO, r: RecentExerciseDTO | undefined) => ({ quick: r?.last ?? null, onQuick: onQuick ? (a: ExerciseAmount) => onQuick(e, a) : undefined });

  return (
    <div className="flex flex-col gap-3">
      <input {...(touch ? {} : { 'data-autofocus': true })} type="search" enterKeyHint="search" className="field h-12 w-full !rounded-2xl !px-4 text-[16px]" placeholder="Buscar: flexiones, bici, press…"
        value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar ejercicio en el catálogo" />
      <div className="chip-row" role="group" aria-label="Filtrar por dónde o con qué">
        {PLACE_FILTERS.map((f) => (
          <button key={f.id} type="button" className="pill flex-none" aria-pressed={place === f.id} onClick={() => setPlace(place === f.id ? null : f.id)}>{f.label}</button>
        ))}
      </div>
      <div className="chip-row -mt-1" role="group" aria-label="Filtrar por músculo">
        <button type="button" className="pill flex-none" aria-pressed={muscle === null} onClick={() => setMuscle(null)}>Todos los músculos</button>
        {MUSCLES.map((m) => (
          <button key={m} type="button" className="pill flex-none" aria-pressed={muscle === m} onClick={() => setMuscle(muscle === m ? null : m)}>{MUSCLE_LABEL[m]}</button>
        ))}
      </div>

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
            {filtering ? `${list.length} ${list.length === 1 ? 'ejercicio' : 'ejercicios'}${muscle ? ` para ${MUSCLE_LABEL[muscle].toLowerCase()}` : ''}` : 'Todos los ejercicios'}
          </div>
          {list.length > 0 && (
            <ul className="card !py-1">
              {list.map((e) => <Row key={e.id} exercise={e} {...quickProps(e, recentOf(e))} onPick={() => onPick(e, recentOf(e))} onInfo={() => onInfo(e)} />)}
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
