'use client';
// Pestaña Ajustes: una lista de secciones y, al tocar una, esa sección con su «volver» (un solo nivel).
// Para todos: ficha y objetivos, avisos y app (RemindersCard), mi rutina (RoutineEditor), comidas habituales y raciones habituales. Solo administrador: Modelos y Monitor.
// La sección abierta la decide el hash (#settings/<sección>), que lee page.tsx.
import { useState, type ReactNode } from 'react';
import useSWR from 'swr';
import type { UsualMealDTO, UsualPortionDTO } from '@nutrition/shared';
import { fetcher, repeatMeal } from '@/lib/api';
import { int, MEAL_TYPE } from '@/lib/format';
import { SETTINGS_SECTIONS, type SettingsSectionId } from '@/lib/navLogic';
import { MacroLine } from './MealCard';
import { ModelsView } from './ModelsView';
import { ObservabilityView } from './ObservabilityView';
import { ProfileCard } from './ProfileCard';
import { RemindersCard } from './RemindersCard';
import { RoutineEditor } from './RoutineEditor';

/** Comidas que se repiten, con cuántas veces y un botón para registrarlas ahora (sin modelo). */
function UsualMeals() {
  const { data } = useSWR<UsualMealDTO[]>('/api/meals/usual', fetcher);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState('');
  if (!data) return <div className="card text-muted">Cargando…</div>;
  if (!data.length) return <div className="card text-ink2">Todavía no hay comidas habituales. Aparecen solas cuando registras la misma comida al menos dos veces en dos meses.</div>;
  const register = async (m: UsualMealDTO) => {
    if (busy) return;
    setBusy(m.mealId);
    setError('');
    try {
      await repeatMeal(m.mealId);
      setDone(m.mealId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar');
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <div className="text-[12.5px] text-muted">Se registran al instante con los gramos de la última vez, sin pasar por ningún modelo. Después puedes corregirlas como cualquier otra.</div>
      {error && <div className="text-[12.5px] text-crit">{error}</div>}
      {data.map((m) => (
        <div key={m.mealId} className="card flex flex-col gap-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="card-title">{MEAL_TYPE[m.type]?.emoji} {m.name}</div>
              <div className="text-[12.5px] text-muted">{m.times} veces · última el {new Date(m.lastEatenAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</div>
            </div>
            <button className="btn btn-primary shrink-0" disabled={busy !== null} onClick={() => void register(m)}>
              {busy === m.mealId ? 'Registrando…' : 'Registrar ahora'}
            </button>
          </div>
          <MacroLine m={m.totals} />
          <div className="text-[12.5px] text-ink2">{m.items.map((i) => `${i.name} ${int(i.grams)} g`).join(' · ')}</div>
          {done === m.mealId && <div className="text-[12.5px] text-good">✓ Registrada. La tienes en Chat y en Hoy.</div>}
        </div>
      ))}
    </>
  );
}

/** Ración habitual por alimento: solo lectura. La calcula el servidor (mediana de lo registrado). */
function UsualPortions() {
  const { data } = useSWR<UsualPortionDTO[]>('/api/meals/usual-portions', fetcher);
  if (!data) return <div className="card text-muted">Cargando…</div>;
  return (
    <>
      <div className="text-[12.5px] text-muted">Lo que sueles comer de cada alimento: la mediana de tus registros de los últimos 90 días (mínimo 3). Se usa como punto de partida cuando una foto o un mensaje no dejan clara la cantidad.</div>
      {data.length === 0 ? (
        <div className="card text-ink2">Todavía no hay raciones habituales. Hacen falta al menos 3 registros del mismo alimento.</div>
      ) : (
        <div className="card !py-1.5">
          {data.map((p) => (
            <div key={p.foodId} className="flex items-baseline gap-2 border-t border-grid py-2 text-[13.5px] first:border-t-0">
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <b className="tabular-nums">{int(p.grams)} g</b>
              <span className="w-[84px] text-right text-[12px] text-muted">{p.samples} registros</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

const Narrow = ({ children }: { children: ReactNode }) => (
  <div className="relative h-full overflow-y-auto">
    <div className="mx-auto flex max-w-[760px] flex-col gap-3 p-4">{children}</div>
  </div>
);

export function SettingsView({ section, isAdmin, onNavigate }: {
  section: SettingsSectionId | null; isAdmin: boolean; onNavigate: (section: SettingsSectionId | null) => void;
}) {
  const visible = SETTINGS_SECTIONS.filter((s) => !s.admin || isAdmin);
  const current = visible.find((s) => s.id === section);

  if (!current) {
    const row = (s: (typeof SETTINGS_SECTIONS)[number]) => (
      <button key={s.id} className="card flex w-full items-center gap-3 text-left" onClick={() => onNavigate(s.id)}>
        <span className="text-[22px]" aria-hidden>{s.icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{s.label}</span>
          <span className="block text-[12.5px] text-muted">{s.hint}</span>
        </span>
        <span className="text-muted" aria-hidden>›</span>
      </button>
    );
    return (
      <Narrow>
        <div className="text-lg font-bold">Ajustes</div>
        {visible.filter((s) => !s.admin).map(row)}
        {isAdmin && <div className="section">Administración</div>}
        {visible.filter((s) => s.admin).map(row)}
      </Narrow>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="mx-auto flex w-full max-w-[1240px] items-center gap-2.5 px-4 pt-3">
        <button className="btn" onClick={() => onNavigate(null)} aria-label="Volver a Ajustes">‹ Ajustes</button>
        <div className="min-w-0 truncate font-bold">{current.label}</div>
      </div>
      <div className="min-h-0 flex-1">
        {current.id === 'profile' && <Narrow><ProfileCard /></Narrow>}
        {current.id === 'reminders' && <Narrow><RemindersCard /></Narrow>}
        {current.id === 'routine' && <Narrow><RoutineEditor /></Narrow>}
        {current.id === 'meals' && <Narrow><UsualMeals /></Narrow>}
        {current.id === 'portions' && <Narrow><UsualPortions /></Narrow>}
        {current.id === 'models' && <ModelsView />}
        {current.id === 'monitor' && <ObservabilityView />}
      </div>
    </div>
  );
}
