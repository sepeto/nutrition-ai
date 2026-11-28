'use client';
// Selector de ejercicio del catálogo (paso 1 del panel «Añadir ejercicio», y el mismo en el editor de rutina):
// buscador con el foco puesto, filtros rápidos por material y por músculo, «lo que sueles hacer» arriba (sale de
// GET /api/exercise/recent) y cada ejercicio con su mini figura de músculos. Lo que no está en el catálogo se manda
// al chat, que es quien tiene criterio para estimar intensidad y músculos.
import { useState } from 'react';
import useSWR from 'swr';
import { EQUIPMENT_LABEL, MUSCLE_LABEL, MUSCLES, type ExerciseDTO, type MuscleId, type RecentExerciseDTO } from '@nutrition/shared';
import { fetcher } from '@/lib/api';
import { amountText, exerciseLevels, filterExercises, PLACE_FILTERS, type PlaceFilter } from '@/lib/exerciseLogic';
import { friendlyError } from '@/lib/usePreview';
import { musclesLine } from './ExerciseInfo';
import { MuscleMini } from './MuscleMap';

/** Deja escrito en el chat un mensaje para apuntar un ejercicio que no está en el catálogo (el chat lee su borrador al abrirse). */
function askChat(query: string) {
  try {
    sessionStorage.setItem('chat:borrador', query.trim() ? `He hecho ${query.trim()}: ` : 'He hecho ');
  } catch { /* almacenamiento bloqueado: se abre el chat sin texto */ }
}

function Row({ exercise, hint, onPick, onInfo }: { exercise: ExerciseDTO; hint?: string; onPick: () => void; onInfo: () => void }) {
  return (
    <li className="flex items-stretch gap-1 border-t border-grid first:border-t-0">
      <button type="button" className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 rounded-xl py-1.5 text-left" onClick={onPick}>
        <MuscleMini levels={exerciseLevels(exercise)} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14.5px] font-semibold">{exercise.name}</span>
          <span className="block truncate text-[12.5px] text-muted first-letter:uppercase">{hint ?? musclesLine(exercise)}</span>
          <span className="block truncate text-[12px] text-muted">{exercise.kind === 'CARDIO' ? 'Cardio · minutos' : EQUIPMENT_LABEL[exercise.equipment]}</span>
        </span>
      </button>
      <button type="button" className="grid w-11 flex-none place-items-center rounded-xl text-[13px] font-bold text-ink2" onClick={onInfo}
        aria-label={`${exercise.animation ? 'Cómo se hace' : 'Qué trabaja'}: ${exercise.name}`}>
        <span className="grid h-8 w-8 place-items-center rounded-full border border-line bg-surface2" aria-hidden>{exercise.animation ? '▶' : 'i'}</span>
      </button>
    </li>
  );
}

export function ExercisePicker({ initialMuscle = null, onPick, onInfo }: {
  initialMuscle?: MuscleId | null; onPick: (e: ExerciseDTO, recent?: RecentExerciseDTO) => void; onInfo: (e: ExerciseDTO) => void;
}) {
  const { data: catalog, error, mutate } = useSWR<ExerciseDTO[]>('/api/exercise/catalog', fetcher, { revalidateOnFocus: false });
  const { data: recents } = useSWR<RecentExerciseDTO[]>('/api/exercise/recent', fetcher);
  const [query, setQuery] = useState('');
  const [place, setPlace] = useState<PlaceFilter | null>(null);
  const [muscle, setMuscle] = useState<MuscleId | null>(initialMuscle);
  const filtering = Boolean(query.trim() || place || muscle);
  const list = catalog ? filterExercises(catalog, { query, place, muscle }) : [];
  const recentOf = (e: ExerciseDTO) => recents?.find((r) => r.exercise.id === e.id);

  return (
    <div className="flex flex-col gap-3">
      <input data-autofocus type="search" enterKeyHint="search" className="field h-12 w-full !rounded-2xl !px-4 text-[16px]" placeholder="Buscar: flexiones, bici, press…"
        value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar ejercicio en el catálogo" />
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5" role="group" aria-label="Filtrar por dónde o con qué">
        {PLACE_FILTERS.map((f) => (
          <button key={f.id} type="button" className="pill flex-none" aria-pressed={place === f.id} onClick={() => setPlace(place === f.id ? null : f.id)}>{f.label}</button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-[13px] font-semibold text-ink2">
        <span className="flex-none">Músculo</span>
        <select className="field h-11 min-w-0 flex-1 !rounded-xl font-normal text-ink" value={muscle ?? ''} onChange={(e) => setMuscle((e.target.value || null) as MuscleId | null)}>
          <option value="">Todos</option>
          {MUSCLES.map((m) => <option key={m} value={m}>{MUSCLE_LABEL[m]}</option>)}
        </select>
      </label>

      {error && (
        <div className="card text-[13.5px]" role="alert">
          <p className="text-crit">{friendlyError(error, 'No se pudo cargar el catálogo.')}</p>
          <button type="button" className="btn-lg mt-2" onClick={() => void mutate()}>Reintentar</button>
        </div>
      )}
      {!catalog && !error && <div className="h-40 animate-pulse rounded-2xl bg-surface2" aria-label="Cargando el catálogo" />}

      {catalog && !filtering && recents && recents.length > 0 && (
        <section aria-label="Lo que sueles hacer">
          <div className="section !mx-0 !mt-0 mb-1">Lo que sueles hacer</div>
          <ul className="card !py-1">
            {recents.slice(0, 5).map((r) => (
              <Row key={r.exercise.id} exercise={r.exercise} hint={`Última vez: ${amountText(r.last, r.exercise)}${r.times > 1 ? ` · ${r.times} veces` : ''}`}
                onPick={() => onPick(r.exercise, r)} onInfo={() => onInfo(r.exercise)} />
            ))}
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
              {list.map((e) => <Row key={e.id} exercise={e} onPick={() => onPick(e, recentOf(e))} onInfo={() => onInfo(e)} />)}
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
