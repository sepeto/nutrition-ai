'use client';
// Ajustes → «Mi rutina»: editor sencillo de la rutina semanal. Por cada día, sus ejercicios (elegidos del catálogo con
// un buscador), minutos o series × repeticiones y carga opcional. Se guarda entera con PUT /api/exercise/routine
// (reemplaza a la anterior). La rutina también se puede dictar por el chat.
import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { EQUIPMENT_LABEL, type ExerciseDTO, type RoutineDTO } from '@nutrition/shared';
import { fetcher, send } from '@/lib/api';
import { groupByWeekday, newRoutineRow, routineToRows, rowsToRoutineInput, searchExercises, WEEKDAYS, type RoutineRow } from '@/lib/exerciseLogic';

type NumField = 'minutes' | 'sets' | 'reps' | 'weightKg';

function NumInput({ value, onChange, label, decimal = false }: { value: string; onChange: (v: string) => void; label: string; decimal?: boolean }) {
  return <input className="field w-[46px] !px-1 text-center tabular-nums" inputMode={decimal ? 'decimal' : 'numeric'} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />;
}

/** Buscador del catálogo para añadir un ejercicio a un día. */
function ExercisePicker({ catalog, onPick, onCancel }: { catalog: ExerciseDTO[]; onPick: (e: ExerciseDTO) => void; onCancel: () => void }) {
  const [query, setQuery] = useState('');
  const results = searchExercises(catalog, query, 8);
  return (
    <div className="mt-2 rounded-xl bg-surface2 p-2">
      <div className="flex gap-2">
        <input autoFocus className="field min-w-0 flex-1" placeholder="Buscar ejercicio…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar ejercicio en el catálogo" />
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
      </div>
      <div className="mt-1.5 flex flex-col">
        {results.length === 0 && <p className="px-1 py-1.5 text-[12.5px] text-muted">No hay ejercicios con ese nombre en el catálogo. Los que no estén se pueden dictar por el chat.</p>}
        {results.map((e) => (
          <button key={e.id} type="button" className="flex items-baseline gap-2 rounded-lg px-1.5 py-1.5 text-left text-[13.5px] hover:bg-surface" onClick={() => onPick(e)}>
            <span className="min-w-0 flex-1 truncate">{e.name}</span>
            <span className="whitespace-nowrap text-[12px] text-muted">{e.kind === 'CARDIO' ? 'minutos' : 'series'} · {EQUIPMENT_LABEL[e.equipment]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function RoutineEditor() {
  const { data: routine, error: loadError } = useSWR<RoutineDTO | null>('/api/exercise/routine', fetcher);
  const { data: catalog } = useSWR<ExerciseDTO[]>('/api/exercise/catalog', fetcher, { revalidateOnFocus: false });
  const [name, setName] = useState('');
  const [rows, setRows] = useState<RoutineRow[]>([]);
  const [dirty, setDirty] = useState(false);
  const [adding, setAdding] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const nextKey = useRef(0);

  // Lo guardado manda mientras no haya cambios sin guardar (también cuando la rutina cambia desde el chat).
  useEffect(() => {
    if (routine === undefined || dirty) return;
    setName(routine?.name ?? 'Mi rutina');
    setRows(routineToRows(routine));
  }, [routine, dirty]);

  if (loadError) return <div className="card text-crit">No se pudo cargar la rutina.</div>;
  if (routine === undefined || !catalog) return <div className="card text-muted">Cargando…</div>;

  const touch = () => { setDirty(true); setSaved(false); setError(''); };
  const setField = (key: string, field: NumField, value: string) => { touch(); setRows((rs) => rs.map((r) => (r.key === key ? { ...r, [field]: value } : r))); };
  const remove = (key: string) => { touch(); setRows((rs) => rs.filter((r) => r.key !== key)); };
  const add = (weekday: number, exercise: ExerciseDTO) => {
    touch();
    setRows((rs) => [...rs, newRoutineRow(weekday, exercise, `new-${nextKey.current++}`)]);
    setAdding(null);
  };
  const save = async () => {
    const result = rowsToRoutineInput(name, rows);
    if (!result.ok) { setError(result.error); return; }
    setBusy(true);
    setError('');
    try {
      await send('PUT', '/api/exercise/routine', result.input);
      setDirty(false);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar');
    } finally {
      setBusy(false);
    }
  };
  const days = groupByWeekday(rows);

  return (
    <>
      <div className="text-[12.5px] text-muted">
        Lo que haces cada día de la semana. En la pestaña Ejercicio verás lo que toca hoy y lo apuntarás con un toque. También puedes dictarla por el chat: «mi rutina: lunes y jueves flexiones 3x15…».
      </div>
      <label className="card flex flex-col gap-1 text-[12.5px] font-semibold text-ink2">Nombre de la rutina
        <input className="field font-normal text-ink" value={name} maxLength={80} onChange={(e) => { touch(); setName(e.target.value); }} />
      </label>

      {WEEKDAYS.map((dayName, idx) => {
        const weekday = idx + 1;
        const items = days[idx]!;
        return (
          <div key={dayName} className="card">
            <div className="flex items-center justify-between gap-2">
              <div className="card-title">{dayName}</div>
              {adding !== weekday && <button type="button" className="btn !py-1 !text-[12.5px]" onClick={() => setAdding(weekday)}>+ Añadir</button>}
            </div>
            {items.length === 0 && adding !== weekday && <div className="mt-0.5 text-[12.5px] text-muted">Descanso.</div>}
            {items.map((r) => (
              <div key={r.key} className="mt-2 border-t border-grid pt-2 first:mt-1">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{r.exercise.name}</span>
                  <button type="button" className="h-[28px] w-[28px] flex-none rounded-full border border-line bg-surface2 font-bold leading-none text-crit" onClick={() => remove(r.key)} aria-label={`Quitar ${r.exercise.name} del ${dayName.toLowerCase()}`}>×</button>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12.5px] text-ink2">
                  {r.exercise.kind === 'CARDIO' ? (
                    <><NumInput value={r.minutes} onChange={(v) => setField(r.key, 'minutes', v)} label={`Minutos de ${r.exercise.name}`} decimal /> min</>
                  ) : (
                    <>
                      <NumInput value={r.sets} onChange={(v) => setField(r.key, 'sets', v)} label={`Series de ${r.exercise.name}`} /> series ×
                      <NumInput value={r.reps} onChange={(v) => setField(r.key, 'reps', v)} label={`Repeticiones de ${r.exercise.name}`} /> {r.exercise.secondsPerRep === 1 ? 's' : 'reps'}
                    </>
                  )}
                  <span className="ml-2 inline-flex items-center gap-1.5">
                    <NumInput value={r.weightKg} onChange={(v) => setField(r.key, 'weightKg', v)} label={`Carga en kilos de ${r.exercise.name} (opcional)`} decimal /> kg <span className="text-muted">(opcional)</span>
                  </span>
                </div>
              </div>
            ))}
            {adding === weekday && <ExercisePicker catalog={catalog} onPick={(e) => add(weekday, e)} onCancel={() => setAdding(null)} />}
          </div>
        );
      })}

      <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2.5">
        <button type="button" className="btn btn-primary" disabled={busy || !dirty} onClick={() => void save()}>{busy ? 'Guardando…' : 'Guardar rutina'}</button>
        {dirty && <button type="button" className="btn" disabled={busy} onClick={() => { setDirty(false); setError(''); }}>Descartar cambios</button>}
        {saved && !dirty && <span className="text-[12.5px] text-good">✓ Guardada</span>}
        {!dirty && !saved && <span className="text-[12.5px] text-muted">{routine ? 'Sin cambios.' : 'Aún no tienes rutina guardada.'}</span>}
        {error && <span className="basis-full text-[12.5px] text-crit">{error}</span>}
      </div>
    </>
  );
}
