'use client';
// Tarjeta de comida. Es LA MISMA en el chat y en el dashboard: corregir en un sitio se ve en el otro.
import { useState } from 'react';
import useSWR from 'swr';
import type { ExtraKey, ExtrasTotals, FoodDTO, Macros, MealDTO, MealItemDTO } from '@nutrition/shared';
import { fetcher, send } from '@/lib/api';
import { FOOD_SOURCE, MEAL_TYPE, dec, hhmm, int } from '@/lib/format';

const Dot = ({ color }: { color: string }) => <i className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: `var(--${color})` }} />;

export function MacroLine({ m, digits = 0, className = '' }: { m: Macros; digits?: number; className?: string }) {
  const f = (n: number) => (digits ? dec(n, digits) : int(n));
  return (
    <span className={`flex flex-wrap gap-x-3 tabular-nums ${className}`}>
      <span><Dot color="prot" />P {f(m.proteinG)} g</span>
      <span><Dot color="carb" />H {f(m.carbsG)} g</span>
      <span><Dot color="fat" />G {f(m.fatG)} g</span>
    </span>
  );
}

const EXTRA_LABEL: [ExtraKey, string][] = [['fiberG', 'Fibra'], ['sugarsG', 'Azúcares'], ['satFatG', 'Saturadas'], ['saltG', 'Sal']];

/** Cifra de un extra: «≥» cuando faltan alimentos sin ese dato (la suma es un mínimo), «—» si no hay ninguno. */
export function extraText(key: ExtraKey, e: { g: number; coverage: number }): string {
  if (e.coverage <= 0) return '—';
  return `${e.coverage < 0.85 ? '≥ ' : ''}${key === 'saltG' ? dec(e.g, 1) : int(e.g)} g`;
}

/** Fibra, azúcares, saturadas y sal de una comida. No pinta nada si ningún ingrediente trae esos datos. */
export function ExtrasLine({ extras, className = '' }: { extras: ExtrasTotals; className?: string }) {
  if (EXTRA_LABEL.every(([k]) => extras[k].coverage <= 0)) return null;
  return (
    <span className={`flex flex-wrap gap-x-3 tabular-nums ${className}`} title="≥ : falta el dato de algún ingrediente, la cifra es un mínimo">
      {EXTRA_LABEL.map(([k, label]) => <span key={k}>{label} {extraText(k, extras[k])}</span>)}
    </span>
  );
}

const NOVA: Record<number, string> = { 1: 'sin procesar', 2: 'ingrediente culinario', 3: 'procesado', 4: 'ultraprocesado' };

/** Lo que dice la etiqueta de un envasado: grado de procesado, alérgenos y, al desplegar, la lista de ingredientes. */
function FoodLabel({ food }: { food: FoodDTO }) {
  const [open, setOpen] = useState(false);
  if (!food.novaGroup && !food.allergens.length && !food.traces.length && !food.ingredients) return null;
  return (
    <div className="mt-1 text-[11.5px] text-muted">
      <div className="flex flex-wrap items-center gap-1">
        {food.novaGroup && <span className={`chip !py-0 !text-[11px] ${food.novaGroup === 4 ? '!text-crit' : ''}`} title="Clasificación NOVA de grado de procesado (1 a 4)">NOVA {food.novaGroup} · {NOVA[food.novaGroup]}</span>}
        {food.allergens.length > 0 && <span className="chip !py-0 !text-[11px]">Contiene: {food.allergens.join(', ')}</span>}
        {food.ingredients && (
          <button type="button" className="chip !py-0 !text-[11px]" onClick={() => setOpen(!open)} aria-expanded={open}>Ingredientes {open ? '▲' : '▼'}</button>
        )}
      </div>
      {open && (
        <p className="mt-1 leading-snug">
          {food.ingredients}
          {food.traces.length > 0 && <span className="block pt-0.5">Puede contener: {food.traces.join(', ')}.</span>}
        </p>
      )}
    </div>
  );
}

/** Barrita con el reparto en GRAMOS entre los tres macros: la misma escala que el texto «P 37 g · G 19 g» de encima. */
function GramsSplit({ m }: { m: Macros }) {
  const parts = [{ c: 'prot', v: m.proteinG }, { c: 'carb', v: m.carbsG }, { c: 'fat', v: m.fatG }];
  const total = parts.reduce((s, p) => s + p.v, 0);
  if (!total) return null;
  return (
    <div className="mt-1.5 flex h-1 max-w-[220px] gap-0.5" title="Reparto de sus gramos por macro">
      {parts.filter((p) => p.v / total > 0.005).map((p) => <i key={p.c} className="min-w-0.5 rounded-sm" style={{ flex: p.v, background: `var(--${p.c})` }} />)}
    </div>
  );
}

/** De dónde salen los valores del alimento. Lo investigado en la web enseña sus fuentes; lo estimado se distingue. */
function FoodOrigin({ food }: { food: FoodDTO }) {
  const [open, setOpen] = useState(false);
  const sources = food.sources ?? [];
  if (food.source === 'RESEARCHED') {
    return (
      <div className="text-[11.5px] text-muted">
        <button type="button" className="chip !py-0 !text-[11px]" onClick={() => setOpen(!open)} aria-expanded={open}
          title="Valores por 100 g: media de varias fuentes web">
          🌐 {sources.length || 3} fuentes {open ? '▲' : '▼'}
        </button>
        {open && (
          <ul className="mt-1 flex flex-col gap-0.5 pl-1">
            {sources.length === 0 && <li>Sin enlaces guardados.</li>}
            {sources.map((src) => (
              <li key={src.url} className="truncate">
                <a href={src.url} target="_blank" rel="noopener noreferrer" className="text-ink2 underline underline-offset-2">{src.title || src.url}</a>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  if (food.source === 'ESTIMATED') {
    return <div className="text-[11.5px] text-muted"><span className="chip !border !border-dashed !border-line !bg-transparent !py-0 !text-[11px] italic" title="Valores por 100 g estimados por Claude, sin fuente">estimado</span></div>;
  }
  return <div className="text-[11.5px] text-muted">{FOOD_SOURCE[food.source]}</div>;
}

function ItemRow({ item, editing, onGrams, onRemove }: { item: MealItemDTO; editing: boolean; onGrams: (g: number) => void; onRemove: () => void }) {
  const step = 'h-[30px] w-[30px] flex-none rounded-full border border-line bg-surface2 font-bold leading-none';
  return (
    <div className="flex items-center gap-2 border-b border-grid py-2 last:border-b-0">
      <div className="min-w-0 flex-1">
        <div>{item.food.name}</div>
        <FoodOrigin food={item.food} />
        <MacroLine m={item} digits={1} className="mt-0.5 text-[12px] text-ink2" />
        <GramsSplit m={item} />
        <FoodLabel food={item.food} />
      </div>
      {editing && <button className={step} onClick={() => onGrams(Math.max(5, item.grams - 10))} aria-label="Menos">−</button>}
      <div className="whitespace-nowrap text-right tabular-nums">
        {item.grams !== item.gramsEstimated && <s className="mr-1 text-[11.5px] text-muted">{int(item.gramsEstimated)} g</s>}
        <b>{int(item.grams)} g</b>
      </div>
      {editing && <button className={step} onClick={() => onGrams(item.grams + 10)} aria-label="Más">+</button>}
      <div className="w-[62px] text-right text-[13px] tabular-nums text-ink2">{int(item.kcal)} kcal</div>
      {editing && <button className={`${step} text-crit`} onClick={onRemove} aria-label={`Quitar ${item.food.name}`}>×</button>}
    </div>
  );
}

export function MealCard({ meal, defaultOpen = false }: { meal: MealDTO; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  // Las escrituras no tocan el estado local: el backend anuncia el cambio y SWR recarga la tarjeta en todas partes.
  const run = (p: Promise<unknown>) => p.then(() => setError('')).catch((e: Error) => setError(e.message));
  const type = MEAL_TYPE[meal.type] ?? MEAL_TYPE.OTHER!;

  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface">
      <button className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        {meal.photoUrl
          ? <img src={meal.photoUrl} alt="" className="h-[42px] w-[42px] flex-none rounded-xl object-cover" />
          : <div className="grid h-[42px] w-[42px] flex-none place-items-center rounded-xl bg-surface2 text-[22px]">{type.emoji}</div>}
        <div className="min-w-0">
          <div className="truncate font-semibold">{meal.name}</div>
          <div className="text-[12.5px] text-muted">{type.label} · {hhmm(meal.localMinutes)} · {meal.items.length} ingredientes{meal.corrected ? ' · corregida' : ''}</div>
        </div>
        <div className="ml-auto whitespace-nowrap text-right font-bold">
          {int(meal.totals.kcal)} kcal
          <div className="text-[11.5px] font-medium text-muted">{open ? '▲ ocultar' : '▼ detalle'}</div>
        </div>
      </button>
      <MacroLine m={meal.totals} className="px-3 pb-2.5 text-[12.5px] text-ink2" />
      {open && (
        <div className="border-t border-line px-3 pb-2.5 pt-1">
          {meal.items.map((item) => (
            <ItemRow key={item.id} item={item} editing={editing}
              onGrams={(grams) => run(send('PATCH', `/api/meal-items/${item.id}`, { grams }))}
              onRemove={() => run(send('DELETE', `/api/meal-items/${item.id}`))} />
          ))}
          <ExtrasLine extras={meal.extras} className="border-t border-grid pt-2 text-[12px] text-ink2" />
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <span className="chip !text-good">✓ Registrada</span>
            {meal.confidence !== null && <span className="chip">Confianza {Math.round(meal.confidence * 100)} %</span>}
            <span className="flex-1" />
            <button className={`btn ${editing ? 'btn-primary' : ''}`} onClick={() => setEditing(!editing)}>{editing ? 'Hecho' : 'Corregir'}</button>
            <button className="btn" onClick={() => confirm('¿Eliminar esta comida?') && run(send('DELETE', `/api/meals/${meal.id}`))}>Eliminar</button>
          </div>
          {error && <p className="pt-1.5 text-[12.5px] text-crit">{error}</p>}
        </div>
      )}
    </div>
  );
}

/** Comidas que la API ya dijo que no existen (404): no se vuelven a pedir en esta sesión. */
const GONE_KEY = 'mealcard.gone';
const gone: Set<string> = (() => {
  try { return new Set<string>(JSON.parse(sessionStorage.getItem(GONE_KEY) ?? '[]') as string[]); } catch { return new Set<string>(); }
})();
function markGone(id: string) {
  gone.add(id);
  try { sessionStorage.setItem(GONE_KEY, JSON.stringify([...gone].slice(-200))); } catch { /* sin almacenamiento: basta la memoria */ }
}

/** Como `fetcher`, pero un 404 no es un error: devuelve null (comida eliminada). */
async function mealFetcher(url: string): Promise<MealDTO | null> {
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (res.ok) return (await res.json()) as MealDTO;
  return fetcher(url) as Promise<MealDTO>; // 401 y demás: el camino común (redirige al login, mensaje de error)
}

const Gone = () => <div className="rounded-2xl border border-line bg-surface px-3 py-1.5 text-[12.5px] italic text-muted">Comida eliminada</div>;

/** Tarjeta a partir de un id (artefacto del chat). Si la comida se eliminó, lo dice y no la vuelve a pedir. */
export function MealCardById({ id }: { id: string }) {
  const [isGone, setGone] = useState(() => gone.has(id));
  // Con clave null SWR no pide nada, ni siquiera cuando el canal de cambios revalida todo lo de /api/meals.
  const { data, error } = useSWR<MealDTO | null>(isGone ? null : `/api/meals/${id}`, mealFetcher, {
    shouldRetryOnError: false,
    onSuccess: (d) => { if (d === null) { markGone(id); setGone(true); } },
  });
  if (isGone || data === null) return <Gone />;
  if (error) return <div className="rounded-2xl border border-line bg-surface px-3 py-1.5 text-[12.5px] italic text-muted">No se pudo cargar la comida.</div>;
  if (!data) return <div className="h-[86px] animate-pulse rounded-2xl bg-surface2" />;
  return <MealCard meal={data} defaultOpen />;
}
