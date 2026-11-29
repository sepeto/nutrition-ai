'use client';
// Pestaña «Hoy» (id `dashboard`): el día de un vistazo, su evolución por horas, la semana, el peso y las comidas.
// La ficha del usuario está en Ajustes.
// Todo sale de servicios deterministas (GET /api/day, /api/range, /api/weights): aquí no hay LLM.
import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import useSWR from 'swr';
import { DAY_START_MINUTES, type DayDTO, type DaySummaryDTO, type ExtraKey, type Macros, type TimelinePoint, type WeightDTO } from '@nutrition/shared';
import { fetcher, send } from '@/lib/api';
import { addDays, dayNumber, dec, hhmm, hourLabel, int, longDate, nowMinutesIn, shortDate, weekdayLetter } from '@/lib/format';
import { roundedStep } from '@/lib/roundedStep';
import { useColors, type Colors } from '@/lib/theme';
import { EnergyCard } from './EnergyCard';
import { MacroLine, MealCard, extraText } from './MealCard';
import { QualityCard } from './QualityCard';
import { WellbeingCard } from './WellbeingCard';

const MACROS = [
  { key: 'proteinG', kcalKey: 'kcalFromProtein', label: 'Proteína', color: 'prot' },
  { key: 'carbsG', kcalKey: 'kcalFromCarbs', label: 'Hidratos', color: 'carb' },
  { key: 'fatG', kcalKey: 'kcalFromFat', label: 'Grasa', color: 'fat' },
] as const;

function Legend({ c }: { c: Colors }) {
  return (
    <div className="mb-1.5 flex flex-wrap gap-x-3.5 text-[12px] text-ink2">
      {MACROS.map((m) => <span key={m.key}><i className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: c[m.color] }} />{m.label}</span>)}
    </div>
  );
}

function Tile({ label, value, goal, unit, color, note }: { label: string; value: number; goal: number; unit: string; color: string; note?: string }) {
  const pct = goal ? Math.min(100, (value / goal) * 100) : 0;
  const left = goal - value;
  return (
    <div className="card !p-3">
      <div className="text-[12px] font-semibold text-muted">{label}</div>
      <div className="mt-0.5 text-[22px] font-bold leading-tight tabular-nums">{int(value)}<span className="ml-1 text-[12.5px] font-medium text-muted">/ {int(goal)} {unit}</span></div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface2"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: `var(--${color})` }} /></div>
      <div className="mt-1 text-[11.5px] text-muted">{left >= 0 ? `Faltan ${int(left)} ${unit}` : `${int(-left)} ${unit} por encima`}</div>
      {note && <div className="text-[11.5px] text-muted">{note}</div>}
    </div>
  );
}

/** Fibra, azúcares, saturadas y sal del día frente a su referencia. Sin barra: unos son mínimos y otros máximos. */
function ExtrasRow({ day }: { day: DayDTO }) {
  const { extras: e, extraRefs: r } = day;
  if (!day.meals.length) return null;
  const cells: { key: ExtraKey; label: string; ref: string; off: boolean }[] = [
    { key: 'fiberG', label: 'Fibra', ref: `mín. ${r.fiberMinG} g`, off: false },
    { key: 'sugarsG', label: 'Azúcares', ref: 'totales', off: false },
    { key: 'satFatG', label: 'Grasa saturada', ref: `máx. ${r.satFatMaxG} g`, off: e.satFatG.g > r.satFatMaxG },
    { key: 'saltG', label: 'Sal', ref: `máx. ${r.saltMaxG} g`, off: e.saltG.g > r.saltMaxG },
  ];
  return (
    <div className="card grid grid-cols-2 gap-x-3 gap-y-2 !p-3 md:grid-cols-4" title="≥ : falta el dato de algún alimento, la cifra es un mínimo">
      {cells.map((c) => (
        <div key={c.key} className="min-w-0">
          <div className="truncate text-[12px] font-semibold text-muted">{c.label}</div>
          <div className="text-[16px] font-bold leading-tight tabular-nums">
            {extraText(c.key, e[c.key])}
            <span className={`ml-1.5 text-[11.5px] font-medium ${c.off ? 'text-crit' : 'text-muted'}`}>{c.ref}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Fila de la gráfica: el acumulado en ese minuto, lo que sumó la comida (`d`) y qué comidas fueron. */
type Row = TimelinePoint & { kind: 'start' | 'meal' | 'hold' | 'end'; at: number; d: TimelinePoint; names: string[] };
type Mode = 'kcal' | 'g';

const ZERO_POINT: TimelinePoint = { minutes: DAY_START_MINUTES, kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, kcalFromProtein: 0, kcalFromCarbs: 0, kcalFromFat: 0 };
const NUM_KEYS = ['kcal', 'proteinG', 'carbsG', 'fatG', 'kcalFromProtein', 'kcalFromCarbs', 'kcalFromFat'] as const;
const mix = (a: TimelinePoint, b: TimelinePoint, t: number): TimelinePoint => {
  const out = { ...b };
  for (const k of NUM_KEYS) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
};
const minus = (a: TimelinePoint, b: TimelinePoint): TimelinePoint => {
  const out = { ...a };
  for (const k of NUM_KEYS) out[k] = a[k] - b[k];
  return out;
};

/**
 * Las comidas son escalones: punto de inicio a cero a las 7:00 y otro al final para que el área llegue al borde.
 * `grow` (0-1) hace crecer el último escalón cuando se acaba de registrar.
 */
function buildRows(day: DayDTO, end: number, grow: number): Row[] {
  const names = (min: number) => day.meals.filter((m) => m.localMinutes === min).map((m) => m.name);
  const tl = day.timeline;
  const meals: Row[] = tl.map((p, i) => {
    const prev = tl[i - 1] ?? ZERO_POINT;
    const shown = i === tl.length - 1 && grow < 1 ? mix(prev, p, grow) : p;
    return { ...shown, kind: 'meal', at: p.minutes, d: minus(p, prev), names: names(p.minutes) };
  });
  const last = meals.at(-1);
  const start: Row = { ...ZERO_POINT, minutes: Math.min(DAY_START_MINUTES, tl[0]?.minutes ?? DAY_START_MINUTES), kind: 'start', at: DAY_START_MINUTES, d: ZERO_POINT, names: [] };
  const tail: Row = { ...(last ?? start), minutes: Math.max(end, last?.minutes ?? 0), kind: 'end', d: ZERO_POINT, names: [] };
  // Un punto más a mitad de cada meseta, con los mismos valores: no cambia el dibujo, pero al tocar la meseta
  // el tooltip se queda con la comida que la empezó (Recharts elige el punto más cercano).
  const rows: Row[] = [start];
  [...meals, tail].forEach((r, i, all) => {
    rows.push(r);
    const next = all[i + 1];
    if (r.kind === 'meal' && next && next.minutes - r.minutes > 2) rows.push({ ...r, kind: 'hold', minutes: (r.minutes + next.minutes) / 2 });
  });
  return rows;
}

const MAX_END = DAY_START_MINUTES + 1440; // 7:00 del día siguiente: ahí acaba el día nutricional
const HOURS = Array.from({ length: 9 }, (_, i) => DAY_START_MINUTES + i * 180); // 7h, 10h … 7h
const axis = (c: Colors) => ({ stroke: c.axis, tick: { fill: c.muted, fontSize: 11 }, tickLine: false });
const tip = (c: Colors) => ({ contentStyle: { background: c.surface, border: `1px solid ${c.grid}`, borderRadius: 10, fontSize: 12.5 }, labelStyle: { color: c.ink, fontWeight: 600 }, itemStyle: { color: c.ink2, padding: 0 } });
const curve = roundedStep(12) as unknown as NonNullable<ComponentProps<typeof Area>['type']>;
const CHART_H = 220;
const MARGIN = { top: 26, left: -14, bottom: 0 };
const PLOT_H = CHART_H - MARGIN.top - 30; // menos el eje X
const SHORT = { proteinG: 'P', carbsG: 'H', fatG: 'G' } as const;
const value = (row: TimelinePoint, m: (typeof MACROS)[number], mode: Mode) => (mode === 'g' ? row[m.key] : row[m.kcalKey]);
const stackTop = (row: TimelinePoint, mode: Mode) => MACROS.reduce((s, m) => s + value(row, m, mode), 0);
const fmt = (n: number, mode: Mode) => (mode === 'g' ? `${int(n)} g` : `${int(n)} kcal`);

function prefersReducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; }
}

type TipProps = { active?: boolean; payload?: ReadonlyArray<{ payload?: unknown }>; c: Colors };
const tipBox = (c: Colors) => ({ background: c.surface, borderColor: c.grid });

/** Al tocar un escalón: qué sumó esa comida (g y kcal por macro) y el acumulado. */
function StepTip({ active, payload, c }: TipProps) {
  const row = payload?.[0]?.payload as Row | undefined;
  if (!active || !row) return null;
  const isMeal = row.kind === 'meal' || row.kind === 'hold';
  return (
    <div className="rounded-[10px] border px-2.5 py-2 text-[12px] text-ink2 shadow-sm" style={tipBox(c)}>
      <div className="font-semibold text-ink">{row.kind === 'end' ? `Hasta las ${hhmm(row.minutes)}` : hhmm(row.at)}{isMeal && row.names.length ? ` · ${row.names.join(' + ')}` : ''}</div>
      {isMeal && (
        <table className="mt-1 tabular-nums">
          <tbody>
            {MACROS.map((m) => (
              <tr key={m.key}>
                <td className="pr-2"><i className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: c[m.color] }} />{m.label}</td>
                <td className="pr-2 text-right">+{dec(row.d[m.key])} g</td>
                <td className="text-right">+{int(row.d[m.kcalKey])} kcal</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="mt-1 border-t pt-1 tabular-nums" style={{ borderColor: c.grid }}>
        {isMeal && <>Esta comida: <b className="text-ink">{int(row.d.kcal)} kcal</b><br /></>}
        Acumulado: <b className="text-ink">{int(row.kcal)} kcal</b> · P {int(row.proteinG)} · H {int(row.carbsG)} · G {int(row.fatG)} g
      </div>
    </div>
  );
}

/** Reparte las etiquetas finales para que no se pisen: como mínimo `gap` (en unidades del eje) entre una y otra. */
function spreadLabels(mids: number[], gap: number, top: number): number[] {
  const out = [...mids];
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i]!, out[i - 1]! + gap);
  const over = (out.at(-1) ?? 0) - top;
  if (over > 0) for (let i = 0; i < out.length; i++) out[i] = out[i]! - over;
  return out;
}

/** Marcas del eje Y: cuatro divisiones redondas. */
function niceTop(v: number) {
  const raw = Math.max(v, 1) / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw)!;
  return step * 4;
}
const quarterTicks = (top: number) => [0, 1, 2, 3, 4].map((i) => (top * i) / 4);
/** En kcal, marcas cada 500 (o cada 1.000 si el día pasa de 3.000). */
const kcalTicks = (top: number) => { const step = top > 3000 ? 1000 : 500; return Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step); };

type DotShape = { cx?: number; cy?: number };

/** Un gráfico de áreas apiladas en escalón redondeado. La altura de cada banda es su valor en la escala del gráfico. */
function StackChart({ rows, mode, top, c, fresh, pulse, x, goal }: {
  rows: Row[]; mode: Mode; top: number; c: Colors; fresh: boolean; pulse: boolean; x: ReactNode; goal?: number;
}) {
  const lastMeal = [...rows].reverse().find((r) => r.kind === 'meal');
  const end = rows.at(-1)!;
  const right = mode === 'g' ? 60 : 50;
  // Etiqueta final de cada banda, a media altura de su tramo final y sin pisarse.
  let below = 0;
  const mids = MACROS.map((m) => { const v = value(end, m, mode); const mid = below + v / 2; below += v; return mid; });
  const labelY = spreadLabels(mids, (13 * top) / PLOT_H, top);
  const [x0, x1] = [rows[0]!.minutes, end.minutes];
  const anchorEnd = lastMeal ? (lastMeal.minutes - x0) / Math.max(1, x1 - x0) > 0.35 : true;
  return (
    <ResponsiveContainer width="100%" height={CHART_H}>
      <AreaChart data={rows} margin={{ ...MARGIN, right }}>
        <CartesianGrid stroke={c.grid} vertical={false} />
        {x}
        <YAxis domain={[0, top]} allowDataOverflow ticks={mode === 'kcal' ? kcalTicks(top) : quarterTicks(top)} tickFormatter={(v: number) => int(v)} {...axis(c)} />
        <Tooltip content={(p) => <StepTip active={p.active} payload={p.payload} c={c} />} cursor={{ stroke: c.muted, strokeDasharray: '3 3' }} />
        {MACROS.map((m) => (
          <Area key={m.key} type={curve} stackId={mode} dataKey={mode === 'g' ? m.key : m.kcalKey} name={m.label}
            stroke={c.surface} strokeWidth={1.2} fill={c[m.color]} fillOpacity={1} activeDot={false} isAnimationActive={false} />
        ))}
        {goal !== undefined && <ReferenceLine y={goal} stroke={c.muted} strokeDasharray="5 4" ifOverflow="extendDomain" />}
        {stackTop(end, mode) > 0 && MACROS.map((m, i) => (
          <ReferenceDot key={`lbl-${m.key}`} x={end.minutes} y={labelY[i]!} ifOverflow="visible" zIndex={700}
            shape={(p: DotShape) => (
              <g>
                <circle cx={(p.cx ?? 0) + 6} cy={p.cy ?? 0} r={3} fill={c[m.color]} />
                <text x={(p.cx ?? 0) + 12} y={(p.cy ?? 0) + 4} fontSize={11.5} fill={c.ink2}>
                  {SHORT[m.key]} {int(value(end, m, mode))}{mode === 'g' ? ' g' : ''}
                </text>
              </g>
            )} />
        ))}
        {lastMeal && (
          <ReferenceDot x={lastMeal.minutes} y={stackTop(lastMeal, mode)} ifOverflow="visible" zIndex={800}
            shape={(p: DotShape) => {
              const cx = p.cx ?? 0;
              const cy = p.cy ?? 0;
              return (
                <g>
                  {pulse && (
                    <circle cx={cx} cy={cy} r={5} fill="none" stroke={c.ink} strokeWidth={1.5}>
                      <animate attributeName="r" values="5;12" dur="1.6s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.6;0" dur="1.6s" repeatCount="indefinite" />
                    </circle>
                  )}
                  <circle cx={cx} cy={cy} r={4.5} fill={c.surface} stroke={c.ink} strokeWidth={2} />
                  <text x={anchorEnd ? cx - 8 : cx + 8} y={cy - 10} textAnchor={anchorEnd ? 'end' : 'start'} fontSize={12} fontWeight={600} fill={c.ink}>
                    {fmt(stackTop(lastMeal, mode), mode)}
                    {fresh && <tspan fontWeight={500} fill={c.ink2}>{` · +${fmt(stackTop(lastMeal.d, mode), mode)}`}</tspan>}
                  </text>
                </g>
              );
            }} />
        )}
      </AreaChart>
    </ResponsiveContainer>
  );
}

function DayCharts({ day, c, isToday, timezone }: { day: DayDTO; c: Colors; isToday: boolean; timezone?: string }) {
  // ¿Hay una comida nueva desde la última vez que se pintó este día? Recuento en memoria y en la sesión.
  const counts = useRef<Record<string, number>>({});
  const [fresh, setFresh] = useState<string | null>(null);
  const [grow, setGrow] = useState(1);
  const [pulse, setPulse] = useState(false);
  const n = day.timeline.length;
  useLayoutEffect(() => {
    const key = `dash.timeline.${day.date}`;
    let prev = counts.current[day.date];
    if (prev === undefined) {
      try { const v = sessionStorage.getItem(key); if (v !== null) prev = Number(v); } catch { /* sin almacenamiento */ }
    }
    counts.current[day.date] = n;
    try { sessionStorage.setItem(key, String(n)); } catch { /* sin almacenamiento */ }
    if (prev === undefined || n === prev) return;
    if (n !== prev + 1) { setFresh(null); return; }
    setFresh(day.date);
    if (prefersReducedMotion()) { setGrow(1); setPulse(false); return; }
    setPulse(true);
    setGrow(0);
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / 600));
      setGrow(1 - (1 - k) ** 3);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); setGrow(1); };
  }, [day.date, n]);

  const isFresh = fresh === day.date;
  const last = day.timeline.at(-1) ?? ZERO_POINT;
  // El eje va de 7h a medianoche como poco; si hay comidas de madrugada o es tarde, hasta las 7h del día siguiente.
  const now = isToday ? nowMinutesIn(timezone) : 0;
  const xEnd = Math.min(MAX_END, Math.max(1440, last.minutes, now));
  // Hoy el área llega a la hora actual (en la zona del usuario); otro día, hasta el final del eje.
  const rows = buildRows(day, isToday ? Math.min(MAX_END, Math.max(now, last.minutes)) : xEnd, isFresh ? grow : 1);
  const x = <XAxis dataKey="minutes" type="number" domain={[DAY_START_MINUTES, xEnd]} allowDataOverflow ticks={HOURS.filter((h) => h <= xEnd)} tickFormatter={hourLabel} {...axis(c)} />;
  const kcalTop = Math.ceil(Math.max(stackTop(last, 'kcal'), day.goalAdjusted.kcal, 1) / 500) * 500;
  const gTop = niceTop(Math.max(stackTop(last, 'g') * 1.08, 40));
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="card">
        <div className="card-title">Calorías acumuladas (kcal)</div>
        <div className="card-sub">Cada banda son las kcal de su macro, una encima de otra. La línea discontinua es tu objetivo.</div>
        <Legend c={c} />
        <StackChart rows={rows} mode="kcal" top={kcalTop} c={c} fresh={isFresh} pulse={isFresh && pulse} x={x} goal={day.goalAdjusted.kcal} />
      </div>
      <div className="card">
        <div className="card-title">Macros acumulados (g)</div>
        <div className="card-sub">Cada banda son los gramos de su macro, uno encima de otro.</div>
        <Legend c={c} />
        <StackChart rows={rows} mode="g" top={gTop} c={c} fresh={isFresh} pulse={isFresh && pulse} x={x} />
      </div>
    </div>
  );
}

/** Toque en una barra de la semana: kcal del día y sus gramos de P/H/G. */
function WeekTip({ active, payload, c }: TipProps) {
  const d = payload?.[0]?.payload as DaySummaryDTO | undefined;
  if (!active || !d) return null;
  return (
    <div className="rounded-[10px] border px-2.5 py-2 text-[12px] text-ink2 shadow-sm" style={tipBox(c)}>
      <div className="font-semibold text-ink">{shortDate(d.date)}</div>
      <div className="tabular-nums"><b className="text-ink">{int(d.kcal)} kcal</b>{d.mealCount ? ` · ${d.mealCount} comidas` : ' · sin registro'}</div>
      {d.mealCount > 0 && <MacroLine m={d} className="mt-0.5" />}
    </div>
  );
}

function WeekCard({ week, goal, selected, c }: { week: DaySummaryDTO[]; goal: Macros; selected: string; c: Colors }) {
  const withData = week.filter((d) => d.mealCount > 0);
  const avg = withData.length ? withData.reduce((s, d) => s + d.kcal, 0) / withData.length : 0;
  return (
    <div className="card">
      <div className="card-title">Últimos 7 días</div>
      <div className="card-sub">{withData.length ? `Media de ${int(avg)} kcal en ${withData.length} días con registro.` : 'Aún no hay días con registro.'}</div>
      <ResponsiveContainer width="100%" height={170}>
        <BarChart data={week} margin={{ top: 8, right: 8, left: -14, bottom: 0 }} barCategoryGap="22%">
          <CartesianGrid stroke={c.grid} vertical={false} />
          <XAxis dataKey="date" tickFormatter={weekdayLetter} {...axis(c)} />
          <YAxis {...axis(c)} />
          <Tooltip content={(p) => <WeekTip active={p.active} payload={p.payload} c={c} />} cursor={{ fill: c.grid, opacity: 0.4 }} />
          <ReferenceLine y={goal.kcal} stroke={c.muted} strokeDasharray="5 4" ifOverflow="extendDomain" />
          <Bar dataKey="kcal" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {week.map((d) => <Cell key={d.date} fill={c.kcal} fillOpacity={d.date === selected ? 1 : 0.45} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function WeightCard({ c, today }: { c: Colors; today: string }) {
  const { data: weights } = useSWR<WeightDTO[]>('/api/weights?days=30', fetcher);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const last = weights?.at(-1);
  const first = weights?.[0];
  const delta = last && first && weights!.length > 1 ? last.weightKg - first.weightKg : null;
  const save = () => {
    const weightKg = Number(value.replace(',', '.'));
    if (!weightKg) return;
    send('POST', '/api/weights', { weightKg, date: today }).then(() => { setValue(''); setError(''); }).catch((e: Error) => setError(e.message));
  };
  return (
    <div className="card">
      <div className="card-title">Peso</div>
      <div className="card-sub">
        {last ? `${dec(last.weightKg)} kg el ${shortDate(last.date)}` : 'Sin registros todavía.'}
        {delta !== null && ` · ${delta > 0 ? '+' : ''}${dec(delta)} kg en 30 días`}
      </div>
      {weights && weights.length > 1 && (
        <ResponsiveContainer width="100%" height={130}>
          <LineChart data={weights} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
            <CartesianGrid stroke={c.grid} vertical={false} />
            <XAxis dataKey="date" tickFormatter={(d: string) => String(dayNumber(d))} {...axis(c)} />
            <YAxis domain={[(min: number) => Math.floor(min - 1), (max: number) => Math.ceil(max + 1)]} {...axis(c)} />
            <Tooltip {...tip(c)} labelFormatter={(d) => shortDate(String(d))} formatter={(v) => [`${dec(Number(v))} kg`, 'Peso']} />
            <Line type="monotone" dataKey="weightKg" stroke={c.kcal} strokeWidth={2} dot={{ r: 3, fill: c.kcal, stroke: c.surface, strokeWidth: 2 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      )}
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input className="field min-w-0 flex-1" inputMode="decimal" placeholder="Peso de hoy (kg)" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Peso de hoy en kilos" />
        <button className="btn btn-primary" disabled={!value}>Guardar</button>
      </form>
      {error && <p className="pt-1.5 text-[12.5px] text-crit">{error}</p>}
    </div>
  );
}

export function DashboardView() {
  const { data: meta } = useSWR<{ today: string; timezone?: string }>('/api/meta', fetcher);
  const [picked, setPicked] = useState<string | null>(null);
  const today = meta?.today;
  const date = picked ?? today;
  const { data: day } = useSWR<DayDTO>(date ? `/api/day?date=${date}` : null, fetcher, { keepPreviousData: true });
  const { data: week } = useSWR<DaySummaryDTO[]>(today ? `/api/range?end=${today}&days=7` : null, fetcher);
  const c = useColors();

  if (!today || !date || !day) return <div className="p-4 text-muted">Cargando…</div>;
  const strip = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  return (
    <div className="relative h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-3 p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
          <div className="min-w-0">
            <div className="text-[12.5px] text-muted">{date === today ? 'Hoy' : 'Día seleccionado'}</div>
            <div className="text-lg font-bold leading-tight first-letter:uppercase">{longDate(date)}</div>
          </div>
          <div className="flex gap-1">
            {strip.map((d) => (
              <button key={d} onClick={() => setPicked(d)} aria-pressed={d === date}
                className={`flex flex-1 flex-col items-center rounded-xl py-1 text-[11px] font-semibold sm:w-9 sm:flex-none ${d === date ? 'bg-accent text-accent-ink' : 'bg-surface2 text-ink2'}`}>
                {weekdayLetter(d)}<span className="text-[14px]">{dayNumber(d)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {/* El objetivo de kcal del día es `goalAdjusted`: el base más la parte del ejercicio que la API decide sumar. */}
          <Tile label="Calorías" value={day.totals.kcal} goal={day.goalAdjusted.kcal} unit="kcal" color="kcal"
            note={day.goalAdjusted.kcal > day.goal.kcal ? `+${int(day.goalAdjusted.kcal - day.goal.kcal)} kcal por ejercicio` : undefined} />
          <Tile label="Proteína" value={day.totals.proteinG} goal={day.goal.proteinG} unit="g" color="prot" />
          <Tile label="Hidratos" value={day.totals.carbsG} goal={day.goal.carbsG} unit="g" color="carb" />
          <Tile label="Grasa" value={day.totals.fatG} goal={day.goal.fatG} unit="g" color="fat" />
        </div>
        <ExtrasRow day={day} />
        <EnergyCard energy={day.energy} />
        <WellbeingCard date={date} isToday={date === today} />

        <DayCharts day={day} c={c} isToday={date === today} timezone={meta?.timezone} />

        <div className="section">Comidas del día</div>
        {day.meals.length === 0 && <div className="card text-ink2">No hay comidas registradas este día. Envía una foto o escríbelo en el chat.</div>}
        <div className="grid gap-3 md:grid-cols-2">
          {day.meals.map((m) => <MealCard key={m.id} meal={m} />)}
        </div>

        <div className="section">Tendencia</div>
        <div className="grid gap-3 md:grid-cols-2">
          {week && <WeekCard week={week} goal={day.goal} selected={date} c={c} />}
          <WeightCard c={c} today={today} />
        </div>
        <QualityCard today={today} />

      </div>
    </div>
  );
}
