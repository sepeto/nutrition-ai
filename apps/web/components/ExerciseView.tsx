'use client';
// Pestaña «Ejercicio»: las kcal y el mapa muscular del día, la rutina de hoy (se confirma con un toque, sin modelo),
// las sesiones del día y el reparto de la semana por grupo muscular. Tocar un músculo (en el mapa o en una barra)
// enseña ejercicios del catálogo que lo trabajan. Todo sale de /api/exercise/*: aquí no se calcula nada.
import { useState } from 'react';
import useSWR from 'swr';
import { EQUIPMENT_LABEL, MUSCLE_LABEL, type ExerciseDayDTO, type ExerciseDTO, type MuscleId, type RoutineTodayDTO, type WeeklyExerciseDTO } from '@nutrition/shared';
import { fetcher, send } from '@/lib/api';
import { amountText, exercisesForMuscle, muscleNames, weekBarScale, weekdayName } from '@/lib/exerciseLogic';
import { addDays, dayNumber, dec, int, longDate, weekdayLetter } from '@/lib/format';
import { MuscleMap } from './MuscleMap';
import { WorkoutCard } from './WorkoutCard';

/** Ejercicios del catálogo para un músculo, con su material. El enlace «Ver técnica» solo si hay vídeo. */
function MuscleExercises({ muscle, onClose }: { muscle: MuscleId; onClose: () => void }) {
  const { data: catalog, error } = useSWR<ExerciseDTO[]>('/api/exercise/catalog', fetcher, { revalidateOnFocus: false });
  const list = catalog ? exercisesForMuscle(catalog, muscle) : [];
  return (
    <div className="card">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="card-title">Ejercicios para {MUSCLE_LABEL[muscle].toLowerCase()}</div>
          <div className="card-sub !mb-1">Del catálogo. Para apuntar uno, díselo al chat.</div>
        </div>
        <button className="btn shrink-0 !px-2.5" onClick={onClose} aria-label="Cerrar la lista de ejercicios">×</button>
      </div>
      {error && <p className="text-[12.5px] text-crit">No se pudo cargar el catálogo.</p>}
      {!catalog && !error && <p className="text-[12.5px] text-muted">Cargando…</p>}
      {catalog && list.length === 0 && <p className="text-[13px] text-ink2">No hay ejercicios en el catálogo para este músculo.</p>}
      {list.map(({ exercise: e, role }) => (
        <div key={e.id} className="flex items-baseline gap-2 border-t border-grid py-2 text-[13.5px] first:border-t-0">
          <span className="min-w-0 flex-1">
            {e.name}
            {role === 'secondary' && <span className="ml-1.5 text-[11.5px] text-muted">de apoyo</span>}
          </span>
          <span className="whitespace-nowrap text-[12px] text-muted">{EQUIPMENT_LABEL[e.equipment]}</span>
          {e.videoUrl && <a href={e.videoUrl} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap text-[12.5px] font-semibold text-ink2 underline underline-offset-2">Ver técnica</a>}
        </div>
      ))}
    </div>
  );
}

/** Lo que toca hoy según la rutina, lo ya hecho y el botón «Hecho». */
function RoutineToday({ routine }: { routine: RoutineTodayDTO }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const day = weekdayName(routine.weekday).toLowerCase();

  if (routine.routineName === null) {
    return (
      <div className="card text-[13.5px] text-ink2">
        <div className="card-title text-ink">Todavía no tienes rutina</div>
        <p className="mt-1">Díctasela al chat, por ejemplo: «mi rutina: lunes y jueves flexiones 3x15 y sentadillas 3x20; sábado 1 h de boxeo». Cada día te enseñaré aquí lo que toca y lo apuntarás con un toque.</p>
        <p className="mt-1.5">También puedes escribirla en <a href="#settings/routine" className="font-semibold underline underline-offset-2">Ajustes → Mi rutina</a>.</p>
      </div>
    );
  }
  if (routine.items.length === 0) {
    return <div className="card text-[13.5px] text-ink2">Hoy, {day}, no toca nada en «{routine.routineName}». Si entrenas igualmente, cuéntaselo al chat.</div>;
  }
  const pending = routine.items.filter((i) => !i.done).length;
  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      await send('POST', '/api/exercise/routine/confirm');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo apuntar');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="card-title">{routine.routineName} · {day}</div>
          <div className="card-sub !mb-1">{pending === 0 ? 'Todo hecho por hoy.' : `${pending === routine.items.length ? 'Sin empezar' : `Quedan ${pending}`}. Las kcal son una estimación con tu peso actual.`}</div>
        </div>
        {pending > 0
          ? <button className="btn btn-primary shrink-0" disabled={busy} onClick={() => void confirm()}>{busy ? 'Apuntando…' : '✓ Hecho'}</button>
          : <span className="chip shrink-0 !text-good">✓ Hecha</span>}
      </div>
      {routine.items.map((i) => (
        <div key={i.id} className="flex items-baseline gap-2 border-t border-grid py-2 text-[13.5px] first:border-t-0">
          <span className={`w-4 flex-none text-center ${i.done ? 'text-good' : 'text-muted'}`} aria-hidden>{i.done ? '✓' : '○'}</span>
          <span className={`min-w-0 flex-1 ${i.done ? 'text-ink2' : ''}`}>{i.exercise.name}<span className="sr-only">{i.done ? ' (hecho)' : ' (pendiente)'}</span></span>
          <b className="whitespace-nowrap tabular-nums">{amountText(i, i.exercise)}</b>
          <span className="w-[62px] flex-none text-right text-[13px] tabular-nums text-ink2">{int(i.estimatedKcal)} kcal</span>
        </div>
      ))}
      {error && <p className="pt-1.5 text-[12.5px] text-crit">{error}</p>}
    </div>
  );
}

/** Series de la semana por grupo muscular: barras con CSS y la franja de referencia detrás. */
function WeekCard({ week, selected, onSelect }: { week: WeeklyExerciseDTO; selected: MuscleId | null; onSelect: (m: MuscleId) => void }) {
  const ref = week.setsReference;
  const scale = weekBarScale(Math.max(0, ...week.muscles.map((m) => m.sets)), ref);
  const sets = (n: number) => (Number.isInteger(n) ? int(n) : dec(n));
  return (
    <div className="card">
      <div className="card-title">Últimos 7 días</div>
      <div className="card-sub">
        {week.sessions} {week.sessions === 1 ? 'sesión' : 'sesiones'} · {int(week.kcal)} kcal · {int(week.cardioMinutes)} min de cardio
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-x-3.5 gap-y-0.5 text-[12px] text-ink2">
        <span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-move" />Series por músculo</span>
        <span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-move2" />Por debajo de la zona</span>
        <span><i className="mr-1 inline-block h-2.5 w-3.5 rounded-sm border-x border-dashed border-muted bg-surface2 align-middle" />Zona orientativa: {ref.min}–{ref.max} series</span>
      </div>
      <div className="flex flex-col">
        {week.muscles.map((m) => (
          <button key={m.muscle} type="button" onClick={() => onSelect(m.muscle)} aria-pressed={selected === m.muscle}
            aria-label={`${m.label}: ${sets(m.sets)} series esta semana. Ver ejercicios`}
            className={`grid grid-cols-[92px_1fr_34px] items-center gap-2 rounded-lg px-1 py-[5px] text-left text-[13px] ${selected === m.muscle ? 'bg-bubble' : ''}`}>
            <span className="truncate">{m.label}</span>
            <span className="relative block h-3 overflow-hidden rounded-full bg-surface2">
              <i className="absolute inset-y-0 border-x border-dashed border-muted bg-grid" style={{ left: `${scale.bandLeft}%`, width: `${scale.bandWidth}%` }} />
              <i className="absolute inset-y-[2px] left-0 rounded-full" style={{ width: `${scale.width(m.sets)}%`, background: m.sets < ref.min ? 'var(--move2)' : 'var(--move)' }} />
            </span>
            <b className="text-right tabular-nums">{sets(m.sets)}</b>
          </button>
        ))}
      </div>
      <p className="mt-2 text-[13px] text-ink2">
        {week.leastWorked
          ? <>Lo menos trabajado esta semana: <b className="text-ink">{MUSCLE_LABEL[week.leastWorked].toLowerCase()}</b>. Toca una barra para ver ejercicios.</>
          : 'Aún no hay series esta semana: en cuanto apuntes alguna, aquí verás qué músculo va más flojo.'}
      </p>
    </div>
  );
}

export function ExerciseView() {
  const { data: meta } = useSWR<{ today: string }>('/api/meta', fetcher);
  const [picked, setPicked] = useState<string | null>(null);
  const [sel, setSel] = useState<{ muscle: MuscleId; from: 'map' | 'week' } | null>(null);
  const today = meta?.today;
  const date = picked ?? today;
  const { data: day } = useSWR<ExerciseDayDTO>(date ? `/api/exercise/day?date=${date}` : null, fetcher, { keepPreviousData: true });
  const { data: week } = useSWR<WeeklyExerciseDTO>(today ? `/api/exercise/week?end=${today}` : null, fetcher);

  if (!today || !date || !day) return <div className="p-4 text-muted">Cargando…</div>;
  const strip = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const isToday = date === today;
  const toggle = (from: 'map' | 'week') => (muscle: MuscleId) => setSel(sel?.muscle === muscle && sel.from === from ? null : { muscle, from });
  const worked = [...day.primaryMuscles, ...day.secondaryMuscles];

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[760px] flex-col gap-3 p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
          <div className="min-w-0">
            <div className="text-[12.5px] text-muted">{isToday ? 'Ejercicio de hoy' : 'Ejercicio del día'}</div>
            <div className="text-lg font-bold leading-tight first-letter:uppercase">{longDate(date)}</div>
          </div>
          <div className="flex gap-1">
            {strip.map((d) => (
              <button key={d} onClick={() => setPicked(d)} aria-pressed={d === date} aria-label={longDate(d)}
                className={`flex flex-1 flex-col items-center rounded-xl py-1 text-[11px] font-semibold sm:w-9 sm:flex-none ${d === date ? 'bg-accent text-accent-ink' : 'bg-surface2 text-ink2'}`}>
                {weekdayLetter(d)}<span className="text-[14px]">{dayNumber(d)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[28px] font-bold leading-none tabular-nums">{int(day.kcal)}</span>
            <span className="text-[13px] font-medium text-muted">kcal de ejercicio</span>
          </div>
          <div className="card-sub !mb-3 mt-1">
            {worked.length ? <>Has trabajado {muscleNames(day.primaryMuscles.length ? day.primaryMuscles : day.secondaryMuscles)}.</> : 'Sin ejercicio apuntado este día.'}
            {day.weightAssumed && ' Calculado con 70 kg: anota tu peso en Hoy para afinarlo.'}
          </div>
          <MuscleMap primary={day.primaryMuscles} secondary={day.secondaryMuscles} selected={sel?.from === 'map' ? sel.muscle : null} onSelect={toggle('map')} />
          <p className="mt-2 text-center text-[11.5px] text-muted">Toca un músculo para ver ejercicios que lo trabajan.</p>
        </div>
        {sel?.from === 'map' && <MuscleExercises muscle={sel.muscle} onClose={() => setSel(null)} />}

        {isToday && (
          <>
            <div className="section">Rutina de hoy</div>
            <RoutineToday routine={day.routine} />
          </>
        )}

        <div className="section">{isToday ? 'Sesiones de hoy' : 'Sesiones del día'}</div>
        {day.workouts.length === 0 && <div className="card text-[13.5px] text-ink2">No hay sesiones este día. Cuéntale al chat lo que has hecho: «40 min de bici y 3 series de 12 de press de hombros».</div>}
        {day.workouts.map((w) => <WorkoutCard key={w.id} workout={w} />)}

        <div className="section">Semana</div>
        {week ? <WeekCard week={week} selected={sel?.from === 'week' ? sel.muscle : null} onSelect={toggle('week')} /> : <div className="card text-muted">Cargando…</div>}
        {sel?.from === 'week' && <MuscleExercises muscle={sel.muscle} onClose={() => setSel(null)} />}
      </div>
    </div>
  );
}
