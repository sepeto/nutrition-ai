'use client';
// Pestaña «Ejercicio», de arriba abajo: qué he hecho (kcal y cuerpo con los músculos pintados según la carga, de hoy
// o de la semana; sesiones del día), qué me toca (rutina de hoy, se confirma con un toque) y la semana por músculo.
// El botón principal «Añadir ejercicio» va fijo al pie y abre el panel; tocar un músculo enseña cuánto se ha trabajado
// y abre el panel ya filtrado. Todo sale de /api/exercise/*: aquí no se calcula ni una kcal.
import { useState } from 'react';
import useSWR from 'swr';
import { MUSCLE_LABEL, MUSCLES, type ExerciseDayDTO, type ExerciseDTO, type MuscleId, type RoutineTodayDTO, type WeeklyExerciseDTO, type WorkoutDTO } from '@nutrition/shared';
import { fetcher, sendExercise } from '@/lib/api';
import { newClientId } from '@/lib/clientLog';
import { amountText, loadText, muscleNames, setsText, toEntryInput, weekBarScale, weekdayName } from '@/lib/exerciseLogic';
import { addDays, dayNumber, int, longDate, weekdayLetter } from '@/lib/format';
import { friendlyError } from '@/lib/usePreview';
import { AddExerciseSheet } from './AddExerciseSheet';
import { ExerciseInfoSheet } from './ExerciseInfo';
import { BodyFigure } from './BodyFigure';
import { LevelDot, MuscleLegend } from './MuscleMap';
import { RoutineEditor } from './RoutineEditor';
import { Sheet } from './Sheet';
import { toast } from './Toast';
import { WeightNudge } from './WeightNudge';
import { WorkoutCard } from './WorkoutCard';

/** Lo que toca hoy según la rutina, lo ya hecho y el botón «Hecho». */
function RoutineToday({ routine, onEdit, onInfo }: { routine: RoutineTodayDTO; onEdit: () => void; onInfo: (e: ExerciseDTO) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const day = weekdayName(routine.weekday).toLowerCase();

  if (routine.routineName === null) {
    return (
      <div className="card text-[13.5px] text-ink2">
        <div className="card-title text-ink">¿Entrenas siempre parecido?</div>
        <p className="mt-1">Crea tu rutina de la semana y cada día apuntarás lo que toca con un solo toque.</p>
        <button type="button" className="btn-lg mt-2.5" onClick={onEdit}>Crear mi rutina</button>
      </div>
    );
  }
  const editButton = <button type="button" className="btn-lg flex-none" onClick={onEdit}>Editar rutina</button>;
  if (routine.items.length === 0) {
    return (
      <div className="card flex items-center gap-3 text-[13.5px] text-ink2">
        <p className="min-w-0 flex-1">Hoy, {day}, descansas según «{routine.routineName}». Si entrenas igualmente, añádelo abajo.</p>
        {editButton}
      </div>
    );
  }
  const pending = routine.items.filter((i) => !i.done).length;
  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      const workout = (await sendExercise('POST', '/api/exercise/routine/confirm')) as WorkoutDTO;
      toast(`Rutina de hoy apuntada · ${int(workout.kcal)} kcal.`, { action: { label: 'Deshacer', run: () => sendExercise('DELETE', `/api/exercise/workouts/${workout.id}`) } });
    } catch (e) {
      setError(friendlyError(e, 'No se pudo apuntar'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="card-title">{routine.routineName} · {day}</div>
          <div className="card-sub !mb-1">{pending === 0 ? 'Todo hecho por hoy.' : pending === routine.items.length ? 'Cuando lo termines, toca «Hecho» y se apunta todo.' : `Quedan ${pending}. «Hecho» apunta lo que falta.`}</div>
        </div>
        {pending === 0 && <span className="chip mt-0.5 shrink-0 !text-good">✓ Hecha</span>}
      </div>
      {routine.items.map((i) => (
        <div key={i.id} className="flex items-center gap-2 border-t border-grid text-[13.5px] first:border-t-0">
          <span className={`w-4 flex-none text-center ${i.done ? 'text-good' : 'text-muted'}`} aria-hidden>{i.done ? '✓' : '○'}</span>
          <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => onInfo(i.exercise)}
            aria-label={`${i.exercise.name} (${i.done ? 'hecho' : 'pendiente'}): ${i.exercise.animation ? 'cómo se hace' : 'qué trabaja'}`}>
            <span className={`min-w-0 truncate ${i.done ? 'text-ink2' : ''}`}>{i.exercise.name}</span>
            {i.exercise.animation && <span className="grid h-5 w-5 flex-none place-items-center rounded-full bg-surface2 text-[9px] text-ink2" aria-hidden>▶</span>}
          </button>
          <b className="whitespace-nowrap tabular-nums">{amountText(i, i.exercise)}</b>
          <span className="w-[62px] flex-none text-right text-[13px] tabular-nums text-ink2">{int(i.estimatedKcal)} kcal</span>
        </div>
      ))}
      {error && <p className="pt-1.5 text-[12.5px] text-crit" role="alert">{error}</p>}
      <div className="flex gap-2 border-t border-grid pt-2.5">
        {pending > 0 && (
          <button type="button" className="btn-lg min-w-0 flex-1 !border-ink" disabled={busy} onClick={() => void confirm()}>{busy ? 'Apuntando…' : '✓ Hecho'}</button>
        )}
        {editButton}
      </div>
    </div>
  );
}

/** Series de la semana por grupo muscular: barras con CSS y la franja de referencia detrás. Tocar una fila abre ejercicios para ese músculo. */
function WeekCard({ week, onPickMuscle }: { week: WeeklyExerciseDTO; onPickMuscle: (m: MuscleId) => void }) {
  const ref = week.setsReference;
  const scale = weekBarScale(Math.max(0, ...week.muscles.map((m) => m.sets)), ref);
  return (
    <div className="card">
      <div className="card-title">Series por músculo · últimos 7 días</div>
      <div className="card-sub tabular-nums">
        {week.sessions} {week.sessions === 1 ? 'sesión' : 'sesiones'} · {int(week.kcal)} kcal · {int(week.cardioMinutes)} min de cardio
      </div>
      <div className="flex flex-col">
        {week.muscles.map((m) => (
          <button key={m.muscle} type="button" onClick={() => onPickMuscle(m.muscle)}
            aria-label={`${m.label}: ${setsText(m.sets)} series esta semana. Ver ejercicios`}
            className="grid min-h-11 grid-cols-[92px_1fr_34px] items-center gap-2 rounded-lg px-1 text-left text-[13px]">
            <span className="truncate">{m.label}</span>
            <span className="relative block h-3 overflow-hidden rounded-full bg-surface2">
              <i className="absolute inset-y-0 border-x border-dashed border-muted bg-grid" style={{ left: `${scale.bandLeft}%`, width: `${scale.bandWidth}%` }} />
              <i className="absolute inset-y-[2px] left-0 rounded-full" style={{ width: `${scale.width(m.sets)}%`, background: m.sets < ref.min ? 'var(--move2)' : 'var(--move)' }} />
            </span>
            <b className="text-right tabular-nums">{setsText(m.sets)}</b>
          </button>
        ))}
      </div>
      <p className="mt-1 text-[13px] text-ink2">
        {week.leastWorked
          ? <>Lo menos trabajado: <b className="text-ink">{MUSCLE_LABEL[week.leastWorked].toLowerCase()}</b>. Toca un músculo para ver ejercicios.</>
          : 'Aún no hay series esta semana. Toca un músculo para ver ejercicios que lo trabajan.'}
      </p>
      <details className="mt-1.5 text-[12.5px] text-ink2">
        <summary className="inline-flex min-h-9 cursor-pointer items-center font-semibold underline underline-offset-2">¿Cómo se lee esto?</summary>
        <p className="mt-1">
          Una <b>serie</b> es un grupo de repeticiones seguidas (3 × 15 son tres series). Cada serie cuenta entera para el músculo principal del ejercicio y media para los que ayudan.
          La franja punteada es la <b>zona orientativa</b> de {ref.min} a {ref.max} series por músculo a la semana: lo que se suele recomendar para progresar.
          Es una referencia, no una obligación. El cardio no suma series: va aparte, en minutos.
        </p>
      </details>
    </div>
  );
}

type Adding = { muscle: MuscleId | null };

export function ExerciseView() {
  const { data: meta } = useSWR<{ today: string }>('/api/meta', fetcher);
  const [picked, setPicked] = useState<string | null>(null);
  const [scope, setScope] = useState<'day' | 'week'>('day');
  const [muscle, setMuscle] = useState<MuscleId | null>(null);
  const [adding, setAdding] = useState<Adding | null>(null);
  const [editingRoutine, setEditingRoutine] = useState(false);
  const [info, setInfo] = useState<ExerciseDTO | null>(null);
  const today = meta?.today;
  const date = picked ?? today;
  const dayKey = date ? `/api/exercise/day?date=${date}` : null;
  const { data: day, error: dayError, mutate: retryDay } = useSWR<ExerciseDayDTO>(dayKey, fetcher, { keepPreviousData: true });
  const { data: week } = useSWR<WeeklyExerciseDTO>(today ? `/api/exercise/week?end=${today}` : null, fetcher);

  if (dayError && !day) {
    return (
      <div className="p-4">
        <div className="card mx-auto max-w-[760px] text-[13.5px]" role="alert">
          <p className="text-crit">{friendlyError(dayError, 'No se pudo cargar el ejercicio.')}</p>
          <button type="button" className="btn-lg mt-2" onClick={() => void retryDay()}>Reintentar</button>
        </div>
      </div>
    );
  }
  if (!today || !date || !day) return <div className="p-4 text-muted" role="status">Cargando…</div>;

  const strip = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const isToday = date === today;
  const dayWord = isToday ? 'hoy' : `el ${longDate(date).split(',')[0]}`;
  const showWeek = scope === 'week' && week;
  const loads = showWeek ? week.muscles : day.muscles;
  const selected = muscle ? loads.find((m) => m.muscle === muscle) : undefined;
  const nothingYet = day.workouts.length === 0;
  const firstUse = nothingYet && isToday && day.routine.routineName === null && (week?.sessions ?? 0) === 0;

  const saveSession = {
    label: isToday ? 'Guardar sesión' : `Guardar en ${dayWord}`,
    run: async (entries: { exercise: ExerciseDTO; amount: Parameters<typeof toEntryInput>[1] }[]) => {
      const workout = (await sendExercise('POST', '/api/exercise/workouts', {
        entries: entries.map((d) => toEntryInput(d.exercise, d.amount)), clientRequestId: newClientId(), ...(isToday ? {} : { date }),
      })) as WorkoutDTO;
      toast(`Sesión guardada · ${int(workout.kcal)} kcal.`, { action: { label: 'Deshacer', run: () => sendExercise('DELETE', `/api/exercise/workouts/${workout.id}`) } });
    },
  };

  return (
    <div className="ex-scope flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[760px] flex-col gap-3 p-4 pb-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
            <div className="min-w-0">
              <div className="text-[12.5px] text-muted">{isToday ? 'Ejercicio de hoy' : 'Ejercicio del día'}</div>
              <h1 className="text-lg font-bold leading-tight first-letter:uppercase">{longDate(date)}</h1>
            </div>
            <div className="flex gap-1" role="group" aria-label="Elegir día">
              {strip.map((d) => (
                <button key={d} onClick={() => { setPicked(d === today ? null : d); setMuscle(null); }} aria-pressed={d === date} aria-label={longDate(d)}
                  className={`flex min-h-11 flex-1 flex-col items-center justify-center rounded-xl text-[11px] font-semibold sm:w-11 sm:flex-none ${d === date ? 'bg-accent text-accent-ink' : 'bg-surface2 text-ink2'}`}>
                  {weekdayLetter(d)}<span className="text-[14px] tabular-nums">{dayNumber(d)}</span>
                </button>
              ))}
            </div>
          </div>

          <section className="card" aria-label="Resumen y cuerpo">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[32px] font-bold leading-none tabular-nums">{int(showWeek ? week.kcal : day.kcal)}</span>
                  <span className="text-[13px] font-medium text-muted">kcal {showWeek ? 'en 7 días' : 'de ejercicio'}</span>
                </div>
              </div>
              <div className="seg flex-none" role="group" aria-label="Qué enseña el cuerpo">
                <button type="button" className="!min-h-9" aria-pressed={scope === 'day'} onClick={() => setScope('day')}>{isToday ? 'Hoy' : 'Día'}</button>
                <button type="button" className="!min-h-9" aria-pressed={scope === 'week'} onClick={() => setScope('week')}>Semana</button>
              </div>
            </div>
            <p className="mb-2 mt-1.5 text-[13px] text-ink2">
              {showWeek
                ? <>{week.sessions} {week.sessions === 1 ? 'sesión' : 'sesiones'} y {int(week.cardioMinutes)} min de cardio en los últimos 7 días.</>
                : nothingYet
                  ? firstUse ? 'Apunta lo que entrenas y verás aquí las kcal y los músculos que has trabajado.' : `Nada apuntado ${dayWord}.`
                  : <>Has trabajado <b className="text-ink">{muscleNames(day.primaryMuscles.length ? day.primaryMuscles : day.secondaryMuscles)}</b>.</>}
            </p>

            <BodyFigure levels={showWeek ? week.levels : day.levels} selected={muscle} onSelect={(m) => setMuscle(m === null || muscle === m ? null : m)} size={300} viewer={430} />

            {/* Etiqueta del músculo tocado. Alto fijo: al seleccionar no se mueve nada de lo de debajo. */}
            <div className="mt-2 flex min-h-[52px] items-center gap-2 rounded-2xl bg-surface2 px-3 py-1" aria-live="polite">
              {selected ? (
                <>
                  <LevelDot level={selected.level} />
                  <span className="min-w-0 flex-1 text-[13.5px] leading-tight"><b>{selected.label}</b><span className="block text-[12.5px] text-ink2">{loadText(selected, showWeek ? 'week' : 'day')}</span></span>
                  <button type="button" className="btn-lg flex-none" onClick={() => setAdding({ muscle: selected.muscle })}>Ver ejercicios</button>
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1 text-[12.5px] text-ink2">Toca un músculo para ver cuánto lo has trabajado.</span>
                  <MuscleLegend className="flex-none !justify-end" />
                </>
              )}
            </div>
            {/* Los 13 músculos como botones para teclado y lector de pantalla (la figura es decorativa). */}
            <ul className="sr-only" aria-label="Músculos">
              {MUSCLES.map((m) => {
                const load = loads.find((l) => l.muscle === m)!;
                return <li key={m}><button type="button" aria-pressed={muscle === m} onClick={() => setMuscle(muscle === m ? null : m)}>{MUSCLE_LABEL[m]}: {loadText(load, showWeek ? 'week' : 'day')}</button></li>;
              })}
            </ul>
            {firstUse && <button type="button" className="btn-lg btn-primary mt-3 w-full" onClick={() => setAdding({ muscle: null })}>+ Añadir mi primer ejercicio</button>}
          </section>

          {day.bodyWeight.assumed && <WeightNudge assumedKg={day.bodyWeight.kg} />}

          {!nothingYet && (
            <>
              <h2 className="section">{isToday ? 'Sesiones de hoy' : 'Sesiones del día'}</h2>
              {day.workouts.map((w) => <WorkoutCard key={w.id} workout={w} />)}
            </>
          )}

          {isToday && (
            <>
              <h2 className="section">{day.routine.routineName === null ? 'Rutina' : 'Lo que toca hoy'}</h2>
              <RoutineToday routine={day.routine} onEdit={() => setEditingRoutine(true)} onInfo={setInfo} />
            </>
          )}

          <h2 className="section">Semana</h2>
          {week ? <WeekCard week={week} onPickMuscle={(m) => setAdding({ muscle: m })} /> : <div className="h-40 animate-pulse rounded-2xl bg-surface2" aria-label="Cargando la semana" />}
        </div>
      </div>

      {/* Botón principal, siempre a mano (en el primer uso ya va dentro de la tarjeta de arriba). */}
      {!firstUse && (
        <div className="flex-none border-t border-line bg-surface px-4 py-2.5">
          <button type="button" className="btn-lg btn-primary mx-auto flex w-full max-w-[728px]" onClick={() => setAdding({ muscle: null })}>
            + Añadir ejercicio{isToday ? '' : ` ${dayWord === 'hoy' ? '' : `· ${longDate(date).split(',')[0]}`}`}
          </button>
        </div>
      )}

      {adding && <AddExerciseSheet context={isToday ? 'Hoy' : longDate(date)} initialMuscle={adding.muscle} submit={saveSession} onClose={() => setAdding(null)} />}
      {editingRoutine && (
        <Sheet title="Mi rutina" subtitle="Qué haces cada día de la semana" onClose={() => setEditingRoutine(false)}>
          <RoutineEditor onDone={() => setEditingRoutine(false)} />
        </Sheet>
      )}
      {info && <ExerciseInfoSheet exercise={info} onClose={() => setInfo(null)} />}
    </div>
  );
}
