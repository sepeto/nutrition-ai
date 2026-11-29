'use client';
// Pestaña «Ejercicio». Primera pantalla: fecha, kcal, el cuerpo con los músculos pintados según la carga (de ese día o
// de 7 días) y la acción principal «+ Añadir ejercicio», SIEMPRE fija al pie (también el primer día). Debajo: sesiones
// del día, lo que toca según la rutina (se confirma con un toque) y la semana por músculo. En escritorio (≥ 1024 px)
// son dos columnas: el cuerpo fijo a la izquierda y lo demás a la derecha. El panel de añadir apunta en el día elegido
// en la tira (hasta 6 días atrás) y lo dice en su cabecera. Tocar un músculo enseña debajo del cuerpo sus tres mejores
// ejercicios (`MuscleFocusCard`), que se apuntan de un toque, y da paso a su ficha (`MuscleSheet`).
// Todo sale de /api/exercise/*: aquí no se calcula ni una kcal.
import { useEffect, useRef, useState } from 'react';
import useSWR, { mutate as mutateGlobal } from 'swr';
import { LOAD_PERIOD_LABEL, LOAD_PERIODS, MUSCLE_LABEL, MUSCLES, type ExerciseDayDTO, type ExerciseDTO, type LoadPeriod, type MuscleId, type MusclePartId, type RoutineTodayDTO, type WeeklyExerciseDTO, type WorkoutDTO } from '@nutrition/shared';
import { fetcher, sendExercise } from '@/lib/api';
import { newClientId } from '@/lib/clientLog';
import { PERIOD_WHEN, amountText, dayPhrase, effectiveToday, kcalText, lateNightNote, loadText, setsDelta, setsText, toEntryInput, weekBarScale, weekdayName, workedText } from '@/lib/exerciseLogic';
import { bodyHeightInFrame, frameHeightForBody } from '@/lib/body3d/logic';
import { addDays, dayNumber, int, longDate, nowMinutesIn, shortDate, weekdayLetter } from '@/lib/format';
import { useCatalog, useRecents } from '@/lib/useCatalog';
import { friendlyError } from '@/lib/usePreview';
import { AddExerciseSheet, type DraftEntry } from './AddExerciseSheet';
import { ExerciseInfoSheet, InfoIcon, hasMove } from './ExerciseInfo';
import { BodyFigure } from './BodyFigure';
import { MuscleFocusCard, MuscleHint, MuscleSheet, MuscleZoom, useFocus, type MuscleFocusActions } from './MuscleFocus';
import { hasPartDiagram } from './PartDiagram';
import { StretchToday } from './StretchToday';
import { LevelDot } from './MuscleMap';
import { RoutineEditor } from './RoutineEditor';
import { WandIcon } from './RoutineWizard';
import { useBackLayer } from '@/lib/nav';
import { Sheet } from './Sheet';
import { toast, toastError } from './Toast';
import { WeightNudge } from './WeightNudge';
import { WorkoutCard } from './WorkoutCard';

/** Lo que toca hoy según la rutina, lo ya hecho y el botón «Hecho». */
function RoutineToday({ routine, onEdit, onWizard, onInfo }: { routine: RoutineTodayDTO; onEdit: () => void; onWizard: () => void; onInfo: (e: ExerciseDTO) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const day = weekdayName(routine.weekday).toLowerCase();

  if (routine.routineName === null) {
    return (
      <div className="card text-[13.5px] text-ink2">
        <div className="card-title text-ink">¿Entrenas siempre parecido?</div>
        <p className="mt-1">Crea tu rutina de la semana y cada día apuntarás lo que toca con un solo toque. El asistente te propone una con seis preguntas.</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button type="button" className="btn-lg btn-primary" onClick={onWizard}><WandIcon /> Crear con el asistente</button>
          <button type="button" className="btn-lg" onClick={onEdit}>Crearla a mano</button>
        </div>
      </div>
    );
  }
  if (routine.expired) {
    return (
      <div className="card text-[13.5px] text-ink2">
        <div className="card-title text-ink">«{routine.routineName}» ya terminó</div>
        <p className="mt-1">Valía hasta el {longDate(routine.endsOn!)}. Puedes renovarla tal cual o preparar otra semana con el asistente.</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button type="button" className="btn-lg btn-primary" onClick={onWizard}><WandIcon /> Nueva con el asistente</button>
          <button type="button" className="btn-lg" onClick={onEdit}>Renovarla</button>
        </div>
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
      toast(`Rutina de hoy apuntada · ${kcalText(workout.kcal)} kcal.`, { ms: 10_000, action: { label: 'Deshacer', run: () => sendExercise('DELETE', `/api/exercise/workouts/${workout.id}`) } });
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
            aria-label={`${i.exercise.name} (${i.done ? 'hecho' : 'pendiente'}): ${hasMove(i.exercise) ? 'cómo se hace' : 'qué trabaja'}`}>
            <span className={`min-w-0 truncate ${i.done ? 'text-ink2' : ''}`}>{i.exercise.name}</span>
            <InfoIcon animated={hasMove(i.exercise)} size={26} />
          </button>
          <b className="whitespace-nowrap tabular-nums">{amountText(i, i.exercise)}</b>
          <span className="w-[62px] flex-none text-right text-[13px] tabular-nums text-ink2">{kcalText(i.estimatedKcal)} kcal</span>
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

/** Elegir el periodo de la carga por músculo: 7 días, semana natural, 30 días o mes natural. */
function PeriodChips({ period, onPeriod }: { period: LoadPeriod; onPeriod: (p: LoadPeriod) => void }) {
  return (
    <div className="chip-row mb-2" role="group" aria-label="Periodo de la carga por músculo">
      {LOAD_PERIODS.map((p) => (
        <button key={p} type="button" aria-pressed={p === period} onClick={() => onPeriod(p)}
          className={`min-h-11 flex-none rounded-full px-3.5 text-[13px] font-semibold ${p === period ? 'bg-accent text-accent-ink' : 'bg-surface2 text-ink2'}`}>
          {LOAD_PERIOD_LABEL[p]}
        </button>
      ))}
    </div>
  );
}

/**
 * Series del periodo elegido por grupo muscular (por defecto los últimos 7 días): barras con CSS (del color del nivel que da la API, la misma rampa
 * que el cuerpo) y la franja de referencia detrás. Tocar una fila abre ejercicios para ese músculo. Sin ninguna serie
 * se pliega a una línea, con «Ver músculos» para quien quiera la lista igualmente.
 */
function WeekCard({ week, period, onPeriod, onPickMuscle }: { week: WeeklyExerciseDTO; period: LoadPeriod; onPeriod: (p: LoadPeriod) => void; onPickMuscle: (m: MuscleId) => void }) {
  const when = PERIOD_WHEN[week.period];
  const range = `${shortDate(week.from)} – ${shortDate(week.to)}`;
  const ref = week.setsReference;
  const scale = weekBarScale(Math.max(0, ...week.muscles.map((m) => m.sets)), ref);
  const empty = week.leastWorked === null;
  const [open, setOpen] = useState(false);
  const rows = (!empty || open) && (
    <div className="flex flex-col">
      {week.muscles.map((m) => {
        const delta = setsDelta(m.sets, week.previousSets[m.muscle]);
        return (
        <button key={m.muscle} type="button" onClick={() => onPickMuscle(m.muscle)}
          aria-label={`${m.label}: ${setsText(m.sets)} series ${when}${delta ? `, ${delta.label}` : ''}. Ver ejercicios`}
          className="grid min-h-11 grid-cols-[92px_1fr_38px_46px] items-center gap-2 rounded-lg px-1 text-left text-[13px]">
          <span className="truncate">{m.label}</span>
          <span className="relative block h-3 overflow-hidden rounded-full bg-surface2">
            <i className="absolute inset-y-0 border-x border-dashed border-muted bg-grid" style={{ left: `${scale.bandLeft}%`, width: `${scale.bandWidth}%` }} />
            <i className="absolute inset-y-[2px] left-0 rounded-full" style={{ width: `${scale.width(m.sets)}%`, background: `var(--m${m.level || 1})` }} />
          </span>
          <b className="text-right tabular-nums">{setsText(m.sets)}</b>
          <span className="text-right text-[11.5px] tabular-nums text-ink2" aria-hidden>{delta?.text}</span>
        </button>
        );
      })}
    </div>
  );
  if (empty) {
    return (
      <div className="card">
        <PeriodChips period={period} onPeriod={onPeriod} />
        <div className="flex items-center gap-3 text-[13.5px] text-ink2">
          <p className="min-w-0 flex-1">Aún no hay series {when} ({range}){week.cardioMinutes > 0 ? ` (${int(week.cardioMinutes)} min de cardio)` : ''}.</p>
          <button type="button" className="btn-lg flex-none" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Ocultar' : 'Ver músculos'}</button>
        </div>
        {open && <div className="mt-2 border-t border-grid pt-1">{rows}<p className="mt-1 text-[12.5px] text-ink2">Toca un músculo para ver ejercicios que lo trabajan.</p></div>}
      </div>
    );
  }
  return (
    <div className="card">
      <PeriodChips period={period} onPeriod={onPeriod} />
      <div className="card-title">Series por músculo · {LOAD_PERIOD_LABEL[week.period].toLowerCase()}</div>
      <div className="card-sub tabular-nums">
        {range} · {week.sessions} {week.sessions === 1 ? 'sesión' : 'sesiones'} · {kcalText(week.kcal)} kcal · {int(week.cardioMinutes)} min de cardio
      </div>
      {rows}
      <p className="mt-1 text-[13px] text-ink2">
        Lo menos trabajado: <b className="text-ink">{MUSCLE_LABEL[week.leastWorked!].toLowerCase()}</b>. Toca un músculo para ver ejercicios.
      </p>
      <details className="mt-1 text-[12.5px] text-ink2">
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-2">¿Cómo se lee esto?</summary>
        <p className="mt-1">
          Una <b>serie</b> es un grupo de repeticiones seguidas (3 × 15 son tres series). Cada serie cuenta entera para el músculo principal del ejercicio y media para los que ayudan.
          La franja punteada es la <b>zona orientativa</b>: de {ref.min} a {ref.max} series por músculo {when} (10 a 20 por semana, lo que se suele recomendar para progresar).
          Es una referencia, no una obligación. El cardio no suma series: va aparte, en minutos.
          La flecha de la derecha compara con el periodo anterior ({shortDate(week.previousFrom)} – {shortDate(week.previousTo)}): ▲ más series, ▼ menos.
        </p>
      </details>
    </div>
  );
}

/** Alto de la ventana, para que el visor del cuerpo quepa en la primera pantalla junto a la fecha, las kcal y el botón. */
function useViewport(): { height: number; wide: boolean } {
  const [size, setSize] = useState({ height: 844, wide: false });
  useEffect(() => {
    const read = () => setSize({ height: window.innerHeight, wide: window.innerWidth >= 1024 });
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);
  return size;
}

/** Hueco de carga con la forma final: cabecera con la tira de días, la tarjeta del cuerpo y dos tarjetas. */
function ViewSkeleton() {
  return (
    <div className="ex-scope h-full overflow-hidden" role="status" aria-label="Cargando el ejercicio">
      <div className="mx-auto flex max-w-[760px] flex-col gap-3 p-4 lg:max-w-[1120px]">
        <div className="flex flex-col gap-2">
          <span className="skel h-3 w-28" /><span className="skel h-6 w-56" />
          <div className="flex gap-1">{Array.from({ length: 7 }, (_, i) => <span key={i} className="skel h-11 flex-1" />)}</div>
        </div>
        <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:gap-5">
          <div className="card flex flex-col gap-3"><span className="skel h-9 w-40" /><span className="skel h-4 w-3/4" /><span className="skel h-[340px] !rounded-[20px]" /></div>
          <div className="flex flex-col gap-3">
            <div className="card flex flex-col gap-2"><span className="skel h-4 w-1/2" /><span className="skel h-3 w-2/3" /><span className="skel h-11" /></div>
            <div className="card flex flex-col gap-2"><span className="skel h-4 w-2/5" /><span className="skel h-3 w-3/5" /><span className="skel h-24" /></div>
          </div>
        </div>
      </div>
    </div>
  );
}

type Adding = { muscle: MuscleId | null; part?: MusclePartId | null; exercise?: ExerciseDTO };

export function ExerciseView() {
  const { data: meta } = useSWR<{ today: string; timezone?: string }>('/api/meta', fetcher);
  const [picked, setPicked] = useState<string | null>(null);
  const [scope, setScope] = useState<'day' | 'week'>('day');
  const [period, setPeriodState] = useState<LoadPeriod>('7d');
  // El periodo elegido se recuerda en este dispositivo (comodidad: si no se puede leer, 7 días).
  useEffect(() => {
    try {
      const saved = localStorage.getItem('exercise.period') as LoadPeriod | null;
      if (saved && LOAD_PERIODS.includes(saved)) setPeriodState(saved);
    } catch { /* sin almacenamiento: 7 días */ }
  }, []);
  const setPeriod = (p: LoadPeriod) => {
    setPeriodState(p);
    try { localStorage.setItem('exercise.period', p); } catch { /* da igual */ }
  };
  const [muscle, setMuscle] = useState<MuscleId | null>(null);
  // El músculo tocado cuenta como un paso: «atrás» lo suelta en vez de salir de la pestaña.
  useBackLayer(muscle !== null, () => setMuscle(null));
  const [adding, setAdding] = useState<Adding | null>(null);
  // Parte del músculo que se está mirando: la comparten la tarjeta y el detalle desplegable. Si es de otro músculo, se ignora.
  const [part, setPart] = useState<MusclePartId | null>(null);
  // Zoom del músculo sobre el cuerpo: se abre solo al tocar un músculo con partes; «Cuerpo entero» lo cierra.
  const [zoomed, setZoomed] = useState(true);
  const { data: focusData } = useFocus(muscle && hasPartDiagram(muscle) ? muscle : null);
  const selectedParts = focusData?.muscle === muscle ? focusData.parts.map((p) => ({ part: p.part, label: p.label, level: p.level, sets: p.sets })) : null;
  const [muscleSheet, setMuscleSheet] = useState(false);
  const [editingRoutine, setEditingRoutine] = useState<false | 'edit' | 'wizard'>(false);
  const [info, setInfo] = useState<ExerciseDTO | null>(null);
  // El día en curso según la última respuesta del servidor: /api/meta puede haberse quedado en ayer (cambia a las 7:00).
  const serverToday = useRef<string | undefined>(undefined);
  const [, bump] = useState(0);
  const today = effectiveToday(meta?.today, serverToday.current);
  const date = picked ?? today;
  const dayKey = date ? `/api/exercise/day?date=${date}` : null;
  const { data: day, error: dayError, mutate: retryDay } = useSWR<ExerciseDayDTO>(dayKey, fetcher, { keepPreviousData: true });
  const { data: week } = useSWR<WeeklyExerciseDTO>(today ? `/api/exercise/week?end=${today}&period=${period}` : null, fetcher, { keepPreviousData: true });
  // Avance en la etiqueta del músculo tocado: su mejor ejercicio (la misma petición que usa la tarjeta de debajo).
  const viewport = useViewport();
  // Se piden ya: cuando se abra el panel de añadir, el catálogo y «lo que sueles hacer» están listos y nada salta.
  useCatalog();
  useRecents();

  const routineDate = day?.routine.date;
  useEffect(() => {
    if (!routineDate || !meta?.today || routineDate <= meta.today || serverToday.current === routineDate) return;
    serverToday.current = routineDate; // la rutina habla ya del día nuevo: la cabecera va con ella
    bump((n) => n + 1);
    void mutateGlobal('/api/meta');
  }, [routineDate, meta?.today]);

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
  if (!today || !date || !day) return <ViewSkeleton />;

  const strip = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const isToday = date === today;
  const phrase = dayPhrase(date, today);
  const showWeek = scope === 'week' && week;
  const when = PERIOD_WHEN[week?.period ?? period];
  const loads = showWeek ? week.muscles : day.muscles;
  const selected = muscle ? loads.find((m) => m.muscle === muscle) : undefined;
  const nothingYet = day.workouts.length === 0;
  const firstUse = nothingYet && isToday && day.routine.routineName === null && (week?.sessions ?? 0) === 0;
  const night = isToday ? lateNightNote(today, nowMinutesIn(meta?.timezone)) : null;
  // El visor cabe casi entero en la primera pantalla con la fecha, las kcal y el botón; en escritorio aprovecha la
  // columna. Lleva un 15 % más de alto (pedido por el usuario: el cuerpo se veía pequeño), a costa de que el botón
  // de guardar quede algo más abajo.
  // El cuerpo 3D y la figura plana se ven igual de grandes (pedido por el usuario): dentro del visor, la leyenda y los
  // botones le quitan sitio al cuerpo, así que el visor crece hasta que su cuerpo mida al menos lo que la figura plana
  // (300 px), y la plana toma el alto con el que se dibuja el cuerpo 3D.
  const viewer = Math.round(Math.max(
    frameHeightForBody(300),
    1.15 * (viewport.wide ? Math.min(560, Math.max(360, viewport.height - 400)) : Math.min(430, Math.max(260, viewport.height - 520))),
  ));
  const flatSize = Math.round(bodyHeightInFrame(viewer));

  const saveSession = {
    label: isToday ? 'Guardar sesión' : `Guardar en ${phrase}`,
    run: async (entries: DraftEntry[], _kcal: number | null, requestId: string) => {
      const workout = (await sendExercise('POST', '/api/exercise/workouts', {
        entries: entries.map((d) => toEntryInput(d.exercise, d.amount)), clientRequestId: requestId, ...(isToday ? {} : { date }),
      })) as WorkoutDTO;
      toast(`Sesión guardada${isToday ? '' : ` en ${phrase}`} · ${kcalText(workout.kcal)} kcal.`, { ms: 10_000, action: { label: 'Deshacer', run: () => sendExercise('DELETE', `/api/exercise/workouts/${workout.id}`) } });
    },
  };

  // Lo que se puede hacer con un ejercicio sugerido para el músculo tocado. Añadir de un toque crea una sesión con la
  // última cantidad en el día elegido; como todo aquí, sin confirmación y con «Deshacer».
  const focusActions: MuscleFocusActions = {
    onQuick: async (exercise, amount) => {
      try {
        const workout = (await sendExercise('POST', '/api/exercise/workouts', {
          entries: [toEntryInput(exercise, amount)], clientRequestId: newClientId(), ...(isToday ? {} : { date }),
        })) as WorkoutDTO;
        toast(`Añadido${isToday ? '' : ` en ${phrase}`}: ${exercise.name} · ${amountText(amount, exercise)} · ${kcalText(workout.kcal)} kcal.`,
          { ms: 10_000, action: { label: 'Deshacer', run: () => sendExercise('DELETE', `/api/exercise/workouts/${workout.id}`) } });
      } catch (e) {
        toastError(e, 'No se pudo añadir');
      }
    },
    onPick: (exercise) => { setMuscleSheet(false); setAdding({ muscle: null, exercise }); },
    onInfo: setInfo,
    onAll: (part) => { setMuscleSheet(false); setAdding({ muscle, part: part ?? null }); },
  };

  return (
    <div className="ex-scope flex h-full flex-col">
      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[760px] flex-col gap-3 p-4 pb-5 lg:max-w-[1120px]">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
            <div className="min-w-0">
              <div className="text-[12.5px] text-muted">{isToday ? 'Ejercicio de hoy' : 'Ejercicio del día'}</div>
              <h1 className="text-lg font-bold leading-tight first-letter:uppercase">{longDate(date)}</h1>
              {night && <p className="text-[12px] text-muted">{night}</p>}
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

          <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:items-start lg:gap-5">
            <section className="card lg:sticky lg:top-4" aria-label="Resumen y cuerpo">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-baseline gap-1.5">
                  <span className="text-[32px] font-bold leading-none tabular-nums">{kcalText(showWeek ? week.kcal : day.kcal)}</span>
                  <span className="text-[13px] font-medium text-ink2">kcal {showWeek ? when : 'de ejercicio'}</span>
                </div>
                <div className="seg-lg flex-none" role="group" aria-label="Qué periodo enseña el cuerpo">
                  <button type="button" aria-pressed={scope === 'day'} onClick={() => setScope('day')}>Este día</button>
                  <button type="button" aria-pressed={scope === 'week'} onClick={() => setScope('week')}>{LOAD_PERIOD_LABEL[period]}</button>
                </div>
              </div>
              <p className="mb-2 mt-1.5 text-[13px] text-ink2">
                {showWeek
                  ? <>{week.sessions} {week.sessions === 1 ? 'sesión' : 'sesiones'} y {int(week.cardioMinutes)} min de cardio {when}.</>
                  : nothingYet
                    ? firstUse ? 'Apunta lo que entrenas y verás aquí las kcal y los músculos trabajados.' : `Nada apuntado ${isToday ? 'hoy' : phrase}.`
                    : workedText(day.primaryMuscles, day.secondaryMuscles) || 'Sesión apuntada.'}
              </p>

              {/* Las partes del músculo tocado se ven en el propio cuerpo: el 3D las pinta sobre el modelo, con etiquetas
                  tocables; la figura plana, sin 3D, pone encima su dibujo ampliado. Tocar una cambia los ejercicios de abajo. */}
              <BodyFigure levels={showWeek ? week.levels : day.levels} selected={muscle}
                onSelect={(m) => { if (m !== null && muscle === m && hasPartDiagram(m) && !zoomed) { setZoomed(true); return; } setZoomed(true); setMuscle(m === null || muscle === m ? null : m); }}
                size={flatSize} viewer={viewer} scope={showWeek ? 'week' : 'day'} period={showWeek ? { weeks: Math.max(1, week.days / 7), when } : undefined}
                parts={selectedParts} part={part} onPart={setPart}
                flatZoom={selected && zoomed && hasPartDiagram(selected.muscle) ? <MuscleZoom key={selected.muscle} load={selected} part={part} onPart={setPart} onClose={() => setZoomed(false)} /> : null} />

              {/* Debajo del cuerpo, una sola pieza: la pista o la tarjeta del músculo tocado. */}
              {selected
                ? <MuscleFocusCard key={selected.muscle} load={selected} loadLine={loadText(selected, showWeek ? 'week' : 'day', when)} actions={focusActions} onMore={() => setMuscleSheet(true)} part={part} onPart={setPart} />
                : <MuscleHint />}
              {/* Todos los músculos como botones para teclado y lector de pantalla (la figura es decorativa). */}
              <ul className="sr-only" aria-label="Músculos">
                {MUSCLES.map((m) => {
                  const load = loads.find((l) => l.muscle === m)!;
                  return <li key={m}><button type="button" aria-pressed={muscle === m} onClick={() => setMuscle(muscle === m ? null : m)}>{MUSCLE_LABEL[m]}: {loadText(load, showWeek ? 'week' : 'day', when)}</button></li>;
                })}
              </ul>
            </section>

            <div className="flex min-w-0 flex-col gap-3">
              {/* El aviso de peso solo cuando ya hay algo calculado con el peso supuesto (nunca con 0 kcal en el primer uso). */}
              {day.weightAssumed && day.bodyWeight.assumed && <WeightNudge assumedKg={day.bodyWeight.kg} />}

              {!nothingYet && (
                <>
                  <h2 className="section">{isToday ? 'Sesiones de hoy' : 'Sesiones del día'}</h2>
                  {day.workouts.map((w) => <WorkoutCard key={w.id} workout={w} />)}
                  <StretchToday muscles={day.primaryMuscles} done={new Set(day.workouts.flatMap((w) => w.entries.map((e) => e.exercise.id)))} onQuick={focusActions.onQuick} onInfo={setInfo} />
                </>
              )}

              {isToday && (
                <>
                  <h2 className="section">{day.routine.routineName === null ? 'Rutina' : 'Lo que toca hoy'}</h2>
                  <RoutineToday routine={day.routine} onEdit={() => setEditingRoutine('edit')} onWizard={() => setEditingRoutine('wizard')} onInfo={setInfo} />
                </>
              )}

              <h2 className="section">Carga por músculo</h2>
              {week
                ? <WeekCard week={week} period={period} onPeriod={setPeriod} onPickMuscle={(m) => setAdding({ muscle: m })} />
                : <div className="card flex flex-col gap-2" role="status" aria-label="Cargando la semana"><span className="skel h-4 w-1/2" /><span className="skel h-3 w-2/3" /><span className="skel h-24" /></div>}
            </div>
          </div>
        </div>
      </div>

      {/* Botón principal: siempre visible sin desplazarse, también el primer día. */}
      <div className="flex-none border-t border-line bg-surface px-4 py-2.5">
        <button type="button" className="btn-lg btn-primary mx-auto flex w-full max-w-[728px]" onClick={() => setAdding({ muscle: null })}>
          <span className="truncate">+ Añadir ejercicio{isToday ? '' : ` · ${phrase}`}</span>
        </button>
      </div>

      {adding && <AddExerciseSheet context={`Añadir a: ${phrase}`} initialMuscle={adding.muscle} initialPart={adding.part} initialExercise={adding.exercise} submit={saveSession} onClose={() => setAdding(null)} />}
      {editingRoutine && (
        <Sheet title={editingRoutine === 'wizard' ? 'Asistente de rutinas' : 'Mi rutina'} subtitle={editingRoutine === 'wizard' ? 'Te propongo una semana; tú la retocas y la creas' : 'Qué haces cada día de la semana'} tall={editingRoutine === 'wizard'} onClose={() => setEditingRoutine(false)}>
          <RoutineEditor onDone={() => setEditingRoutine(false)} startWizard={editingRoutine === 'wizard'} suggestFocus={week?.leastWorked} />
        </Sheet>
      )}
      {muscleSheet && selected && <MuscleSheet load={selected} week={week} actions={focusActions} onClose={() => setMuscleSheet(false)} />}
      {info && <ExerciseInfoSheet exercise={info} onClose={() => setInfo(null)} onOpen={setInfo} />}
    </div>
  );
}
