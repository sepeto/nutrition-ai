'use client';
// Editor de la rutina semanal. Se abre en Ajustes → «Mi rutina» y también desde la pestaña Ejercicio («Editar rutina»,
// dentro de un panel). Por cada día: sus ejercicios (elegidos con el mismo panel «Añadir ejercicio»), la cantidad con
// los mismos controles grandes, y las kcal estimadas y los músculos del día (POST /api/exercise/preview: la web no
// calcula). Se guarda entera con PUT /api/exercise/routine; «Borrar rutina» la elimina de verdad y se puede deshacer.
// Arriba, la varita: el asistente (`RoutineWizard`) propone una semana y la deja aquí como BORRADOR sin guardar, con
// «cambiar por otro» en cada ejercicio. «¿Cuánto dura?» fija la vigencia (esta semana, varias o sin fin).
import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import type { MuscleId, RoutineDTO, RoutinePlanDTO } from '@nutrition/shared';
import { fetcher, sendExercise } from '@/lib/api';
import { amountText, groupByWeekday, newRoutineRow, routineToRows, rowAmount, rowsToRoutineInput, toEntryInput, WEEKDAYS, withAmount, type RoutineRow } from '@/lib/exerciseLogic';
import { int, longDate } from '@/lib/format';
import { useBackLayer } from '@/lib/nav';
import { planToRows, swapRow, WEEKS_OPTIONS } from '@/lib/routineWizardLogic';
import { friendlyError, usePreview } from '@/lib/usePreview';
import { AddExerciseSheet } from './AddExerciseSheet';
import { AmountControls } from './AmountControls';
import { MuscleMini } from './MuscleMap';
import { RoutineWizard, WandIcon } from './RoutineWizard';
import { toast } from './Toast';

/** Un día de la rutina: cabecera con kcal y músculos estimados, sus ejercicios y el botón de añadir. */
function DayCard({ dayName, rows, openKey, onOpen, onChange, onRemove, onAdd }: {
  dayName: string; rows: RoutineRow[]; openKey: string | null; onOpen: (key: string | null) => void;
  onChange: (row: RoutineRow) => void; onRemove: (key: string) => void; onAdd: () => void;
}) {
  // Solo entran en la vista previa las filas con la cantidad completa (mientras se teclea puede faltar un número).
  const complete = rows.filter((r) => { const a = rowAmount(r); return a.minutes != null || (a.sets != null && a.reps != null); });
  const preview = usePreview(complete.map((r) => toEntryInput(r.exercise, rowAmount(r))));
  return (
    <section className="card" aria-label={dayName}>
      <div className="flex items-center gap-3">
        {rows.length > 0 && <MuscleMini levels={preview.data?.levels ?? {}} height={44} />}
        <div className="min-w-0 flex-1">
          <h3 className="card-title">{dayName}</h3>
          <div className={`text-[12.5px] tabular-nums text-muted transition-opacity ${preview.loading ? 'opacity-50' : ''}`}>
            {rows.length === 0 ? 'Descanso' : preview.error ? 'No se pudieron calcular las kcal' : preview.data ? `${rows.length} ${rows.length === 1 ? 'ejercicio' : 'ejercicios'} · unas ${int(preview.data.kcal)} kcal` : 'Calculando…'}
          </div>
        </div>
        <button type="button" className="btn-lg flex-none" onClick={onAdd} aria-label={`Añadir ejercicio al ${dayName.toLowerCase()}`}>+ Añadir</button>
      </div>
      {rows.map((r) => {
        const open = openKey === r.key;
        return (
          <div key={r.key} className="mt-2 border-t border-grid pt-1">
            <div className="flex items-center gap-1.5">
              <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={open} onClick={() => onOpen(open ? null : r.key)}>
                <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{r.exercise.name}</span>
                <b className="whitespace-nowrap text-[13.5px] tabular-nums">{amountText(rowAmount(r), r.exercise)}</b>
                <span className="text-[11.5px] text-muted" aria-hidden>{open ? '▲' : '▼'}</span>
              </button>
              {!!r.alternatives?.length && (
                <button type="button" className="icon-btn press !h-9 !w-9" onClick={() => onChange(swapRow(r))} aria-label={`Cambiar ${r.exercise.name} por otro parecido`} title="Cambiar por otro"><span aria-hidden>↻</span></button>
              )}
              <button type="button" className="icon-btn !h-9 !w-9 text-crit" onClick={() => onRemove(r.key)} aria-label={`Quitar ${r.exercise.name} del ${dayName.toLowerCase()}`}><span aria-hidden>×</span></button>
            </div>
            {open && (
              <div className="mb-1 mt-1 rounded-2xl bg-surface2 p-3">
                <AmountControls exercise={r.exercise} value={rowAmount(r)} onChange={(a) => onChange(withAmount(r, a))} help={false} />
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

/**
 * `onDone`: cuando el editor va dentro de un panel, lo cierra tras guardar o borrar. `startWizard`: abre directamente
 * el asistente. `suggestFocus`: el músculo menos trabajado estos días, que el asistente propone reforzar.
 */
export function RoutineEditor({ onDone, startWizard = false, suggestFocus }: { onDone?: () => void; startWizard?: boolean; suggestFocus?: MuscleId | null }) {
  const { data: routine, error: loadError, mutate } = useSWR<RoutineDTO | null>('/api/exercise/routine', fetcher);
  const [name, setName] = useState('');
  const [rows, setRows] = useState<RoutineRow[]>([]);
  const [dirty, setDirty] = useState(false);
  const [adding, setAdding] = useState<number | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const nextKey = useRef(0);
  const [wizard, setWizard] = useState(startWizard);
  /** Lo que hay en pantalla es un borrador del asistente (aún sin guardar). */
  const [fromWizard, setFromWizard] = useState(false);
  /** Vigencia elegida: semanas contando esta, null = sin fin, undefined = la que ya tuviera la rutina. */
  const [weeks, setWeeks] = useState<number | null | undefined>(undefined);
  useBackLayer(wizard, () => setWizard(false));

  // Lo guardado manda mientras no haya cambios sin guardar (también cuando la rutina cambia desde el chat).
  useEffect(() => {
    if (routine === undefined || dirty) return;
    setName(routine?.name ?? 'Mi rutina');
    setRows(routineToRows(routine));
  }, [routine, dirty]);

  if (loadError) {
    return (
      <div className="card text-[13.5px]" role="alert">
        <p className="text-crit">{friendlyError(loadError, 'No se pudo cargar la rutina.')}</p>
        <button type="button" className="btn-lg mt-2" onClick={() => void mutate()}>Reintentar</button>
      </div>
    );
  }
  if (routine === undefined) return <div className="h-40 animate-pulse rounded-2xl bg-surface2" aria-label="Cargando la rutina" />;

  const touch = () => { setDirty(true); setError(''); };
  const discard = () => { setDirty(false); setFromWizard(false); setWeeks(undefined); setError(''); };
  const takeDraft = (plan: RoutinePlanDTO) => {
    setName(plan.name);
    setRows(planToRows(plan));
    setWeeks(1);
    setFromWizard(true);
    setOpenKey(null);
    touch();
    setWizard(false);
  };
  if (wizard) return <RoutineWizard suggestFocus={suggestFocus} onDraft={takeDraft} onCancel={() => setWizard(false)} />;
  const save = async () => {
    const result = rowsToRoutineInput(name, rows);
    if (!result.ok) { setError(result.error); return; }
    setBusy(true);
    setError('');
    try {
      await sendExercise('PUT', '/api/exercise/routine', weeks === undefined ? result.input : { ...result.input, weeks });
      const created = fromWizard;
      discard();
      toast(created ? 'Rutina creada. En Ejercicio verás lo que toca cada día.' : 'Rutina guardada.');
      onDone?.();
    } catch (e) {
      setError(friendlyError(e, 'No se pudo guardar'));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!routine) return;
    setBusy(true);
    setError('');
    try {
      await sendExercise('DELETE', '/api/exercise/routine');
      discard();
      const items = routine.items.map((i) => ({ weekday: i.weekday, ...toEntryInput(i.exercise, i) }));
      toast('Rutina borrada. Tus sesiones ya hechas siguen ahí.', { action: { label: 'Deshacer', run: () => sendExercise('PUT', '/api/exercise/routine', { name: routine.name, items }) } });
      onDone?.();
    } catch (e) {
      setError(friendlyError(e, 'No se pudo borrar'));
    } finally {
      setBusy(false);
    }
  };
  const days = groupByWeekday(rows);
  const empty = rows.length === 0;
  // Qué opción de vigencia está marcada: la elegida o, si no se ha tocado, «sin fin» cuando la rutina no caduca.
  const weeksOn = (w: number | null) => (weeks !== undefined ? weeks === w : w === null && !routine?.endsOn);

  return (
    <div className="ex-scope flex flex-col gap-3">
      {fromWizard ? (
        <div className="card pop text-[13.5px]">
          <div className="card-title flex items-center gap-1.5"><WandIcon /> Borrador del asistente</div>
          <p className="mt-1 text-ink2">
            Aún no está guardado. Retócalo: «↻» cambia un ejercicio por otro parecido, «×» lo quita y «+ Añadir» suma los que quieras.
            {routine ? ` Al crearla sustituirá a «${routine.name}».` : ''}
          </p>
          <button type="button" className="btn-lg mt-2" onClick={() => setWizard(true)}>Empezar otra vez las preguntas</button>
        </div>
      ) : (
        <button type="button" className="card press flex items-center gap-3 text-left" onClick={() => setWizard(true)}>
          <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-accent text-accent-ink"><WandIcon size={20} /></span>
          <span className="min-w-0 flex-1">
            <span className="card-title block">Asistente de rutinas</span>
            <span className="block text-[12.5px] text-ink2">Seis preguntas y te propongo una semana a tu medida.</span>
          </span>
          <span className="text-muted" aria-hidden>›</span>
        </button>
      )}
      {routine?.expired && !fromWizard && (
        <p className="card text-[13.5px] text-ink2" role="status">Esta rutina terminó el {longDate(routine.endsOn!)}. Elige abajo cuánto dura y guárdala para renovarla, o deja que el asistente te proponga otra.</p>
      )}
      <p className="text-[13px] text-ink2">
        {routine || !empty
          ? 'Lo que haces cada día de la semana. En Ejercicio verás lo que toca hoy y lo apuntarás con un toque.'
          : 'Elige qué haces cada día con «+ Añadir». Luego, en Ejercicio, verás lo que toca hoy y lo apuntarás con un toque. Los días sin nada son de descanso.'}
      </p>
      <label className="card flex flex-col gap-1 text-[12.5px] font-semibold text-ink2">Nombre de la rutina
        <input className="field h-11 text-[15px] font-normal text-ink" value={name} maxLength={80} onChange={(e) => { touch(); setName(e.target.value); }} />
      </label>

      <section className="card" aria-label="Cuánto dura la rutina">
        <h3 className="card-title">¿Cuánto dura?</h3>
        <p className="card-sub">
          {weeks === undefined && routine?.endsOn
            ? `Ahora vale hasta el ${longDate(routine.endsOn)}. Elige otra duración para cambiarlo (cuenta desde esta semana).`
            : 'Esta semana, varias o sin fecha de fin (en domingo cuenta desde mañana). Cuando termina deja de proponerte lo de cada día, y puedes renovarla.'}
        </p>
        <div className="seg" role="group" aria-label="Duración">
          {WEEKS_OPTIONS.map((o) => <button key={o.label} type="button" aria-pressed={weeksOn(o.weeks)} onClick={() => { touch(); setWeeks(o.weeks); }}>{o.label}</button>)}
        </div>
      </section>

      {WEEKDAYS.map((dayName, idx) => (
        <DayCard key={dayName} dayName={dayName} rows={days[idx]!} openKey={openKey} onOpen={setOpenKey} onAdd={() => setAdding(idx + 1)}
          onChange={(row) => { touch(); setRows((rs) => rs.map((r) => (r.key === row.key ? row : r))); }}
          onRemove={(key) => { touch(); setRows((rs) => rs.filter((r) => r.key !== key)); }} />
      ))}

      {routine && !fromWizard && (
        <button type="button" className="btn-lg self-start !text-crit" disabled={busy} onClick={() => void remove()}>Borrar rutina</button>
      )}

      <div className="sticky bottom-0 z-[1] -mx-1 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2.5 shadow-lg">
        <button type="button" className="btn-lg btn-primary" disabled={busy || !dirty || empty} onClick={() => void save()}>{busy ? 'Guardando…' : fromWizard ? 'Crear rutina' : 'Guardar rutina'}</button>
        {dirty && <button type="button" className="btn-lg" disabled={busy} onClick={discard}>Descartar</button>}
        {!dirty && <span className="text-[12.5px] text-muted">{routine ? 'Sin cambios.' : 'Aún no tienes rutina.'}</span>}
        {dirty && empty && <span className="text-[12.5px] text-muted">Añade algún ejercicio.</span>}
        {error && <span className="basis-full text-[12.5px] text-crit" role="alert">{error}</span>}
      </div>

      {adding !== null && (
        <AddExerciseSheet title={`Añadir al ${WEEKDAYS[adding - 1]!.toLowerCase()}`} context={`Rutina · ${WEEKDAYS[adding - 1]!.toLowerCase()}`} onClose={() => setAdding(null)}
          submit={{
            label: `Añadir al ${WEEKDAYS[adding - 1]!.toLowerCase()}`,
            run: async (entries) => {
              touch();
              setRows((rs) => [...rs, ...entries.map((d) => withAmount(newRoutineRow(adding, d.exercise, `new-${nextKey.current++}`), d.amount))]);
            },
          }} />
      )}
    </div>
  );
}
