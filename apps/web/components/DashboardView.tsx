'use client';
// Pestaña Dashboard: el día de un vistazo, su evolución por horas, la semana, el peso, las comidas y la ficha.
// Todo sale de servicios deterministas (GET /api/day, /api/range, /api/weights): aquí no hay LLM.
import { useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import useSWR from 'swr';
import type { DayDTO, DaySummaryDTO, Macros, TimelinePoint, WeightDTO } from '@nutrition/shared';
import { fetcher, send } from '@/lib/api';
import { addDays, dayNumber, dec, hhmm, int, longDate, shortDate, weekdayLetter } from '@/lib/format';
import { useColors, type Colors } from '@/lib/theme';
import { MealCard } from './MealCard';
import { ProfileCard } from './ProfileCard';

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

function Tile({ label, value, goal, unit, color }: { label: string; value: number; goal: number; unit: string; color: string }) {
  const pct = goal ? Math.min(100, (value / goal) * 100) : 0;
  const left = goal - value;
  return (
    <div className="card !p-3">
      <div className="text-[12px] font-semibold text-muted">{label}</div>
      <div className="mt-0.5 text-[22px] font-bold leading-tight tabular-nums">{int(value)}<span className="ml-1 text-[12.5px] font-medium text-muted">/ {int(goal)} {unit}</span></div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface2"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: `var(--${color})` }} /></div>
      <div className="mt-1 text-[11.5px] text-muted">{left >= 0 ? `Faltan ${int(left)} ${unit}` : `${int(-left)} ${unit} por encima`}</div>
    </div>
  );
}

/** Las comidas son escalones: se añade un punto de inicio a cero y otro al final para que el área llegue a los bordes. */
function steps(timeline: TimelinePoint[], end: number) {
  const zero: TimelinePoint = { minutes: 0, kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, kcalFromProtein: 0, kcalFromCarbs: 0, kcalFromFat: 0 };
  const last = timeline.at(-1) ?? zero;
  return [zero, ...timeline, { ...last, minutes: Math.max(end, last.minutes) }];
}

const HOURS = [0, 6, 9, 12, 15, 18, 21, 24].map((h) => h * 60);
const axis = (c: Colors) => ({ stroke: c.axis, tick: { fill: c.muted, fontSize: 11 }, tickLine: false });
const tip = (c: Colors) => ({ contentStyle: { background: c.surface, border: `1px solid ${c.grid}`, borderRadius: 10, fontSize: 12.5 }, labelStyle: { color: c.ink, fontWeight: 600 }, itemStyle: { color: c.ink2, padding: 0 } });

function DayCharts({ day, c, isToday }: { day: DayDTO; c: Colors; isToday: boolean }) {
  const now = new Date();
  const data = steps(day.timeline, isToday ? now.getHours() * 60 + now.getMinutes() : 1440);
  // El eje empieza a las 6:00 salvo que haya una comida anterior: de madrugada casi nunca hay datos.
  const start = (day.timeline[0]?.minutes ?? 1440) < 420 ? 0 : 360;
  const x = <XAxis dataKey="minutes" type="number" domain={[start, 1440]} allowDataOverflow ticks={HOURS.filter((h) => h >= start)} tickFormatter={(m: number) => `${m / 60}h`} {...axis(c)} />;
  const kcalTop = Math.ceil(Math.max(day.totals.kcal, day.goal.kcal) / 500) * 500;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="card">
        <div className="card-title">Calorías acumuladas</div>
        <div className="card-sub">De qué macro viene cada parte. La línea discontinua es tu objetivo.</div>
        <Legend c={c} />
        <ResponsiveContainer width="100%" height={210}>
          <AreaChart data={data} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
            <CartesianGrid stroke={c.grid} vertical={false} />
            {x}
            <YAxis domain={[0, kcalTop]} ticks={Array.from({ length: kcalTop / 500 + 1 }, (_, i) => i * 500)} {...axis(c)} />
            <Tooltip {...tip(c)} labelFormatter={(m) => hhmm(Number(m))} formatter={(v, n) => [`${int(Number(v))} kcal`, n]} />
            <ReferenceLine y={day.goal.kcal} stroke={c.muted} strokeDasharray="5 4" />
            {MACROS.map((m) => <Area key={m.key} type="stepAfter" stackId="kcal" dataKey={m.kcalKey} name={m.label} stroke={c[m.color]} strokeWidth={2} fill={c[m.color]} fillOpacity={0.45} isAnimationActive={false} />)}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="card">
        <div className="card-title">Macronutrientes acumulados</div>
        <div className="card-sub">Gramos de cada macro a lo largo del día.</div>
        <Legend c={c} />
        <ResponsiveContainer width="100%" height={210}>
          <AreaChart data={data} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
            <CartesianGrid stroke={c.grid} vertical={false} />
            {x}
            <YAxis {...axis(c)} />
            <Tooltip {...tip(c)} labelFormatter={(m) => hhmm(Number(m))} formatter={(v, n) => [`${dec(Number(v))} g`, n]} />
            {MACROS.map((m) => <Area key={m.key} type="stepAfter" dataKey={m.key} name={m.label} stroke={c[m.color]} strokeWidth={2} fill={c[m.color]} fillOpacity={0.16} isAnimationActive={false} />)}
          </AreaChart>
        </ResponsiveContainer>
      </div>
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
          <Tooltip {...tip(c)} cursor={{ fill: c.grid, opacity: 0.4 }} labelFormatter={(d) => shortDate(String(d))} formatter={(v) => [`${int(Number(v))} kcal`, 'Calorías']} />
          <ReferenceLine y={goal.kcal} stroke={c.muted} strokeDasharray="5 4" />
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
  const { data: meta } = useSWR<{ today: string }>('/api/meta', fetcher);
  const [picked, setPicked] = useState<string | null>(null);
  const today = meta?.today;
  const date = picked ?? today;
  const { data: day } = useSWR<DayDTO>(date ? `/api/day?date=${date}` : null, fetcher, { keepPreviousData: true });
  const { data: week } = useSWR<DaySummaryDTO[]>(today ? `/api/range?end=${today}&days=7` : null, fetcher);
  const c = useColors();

  if (!today || !date || !day) return <div className="p-4 text-muted">Cargando…</div>;
  const strip = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-3 p-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="text-[12.5px] text-muted">{date === today ? 'Hoy' : 'Día seleccionado'}</div>
            <div className="text-lg font-bold first-letter:uppercase">{longDate(date)}</div>
          </div>
          <div className="flex gap-1">
            {strip.map((d) => (
              <button key={d} onClick={() => setPicked(d)} aria-pressed={d === date}
                className={`flex w-9 flex-col items-center rounded-xl py-1 text-[11px] font-semibold ${d === date ? 'bg-accent text-accent-ink' : 'bg-surface2 text-ink2'}`}>
                {weekdayLetter(d)}<span className="text-[14px]">{dayNumber(d)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Calorías" value={day.totals.kcal} goal={day.goal.kcal} unit="kcal" color="kcal" />
          <Tile label="Proteína" value={day.totals.proteinG} goal={day.goal.proteinG} unit="g" color="prot" />
          <Tile label="Hidratos" value={day.totals.carbsG} goal={day.goal.carbsG} unit="g" color="carb" />
          <Tile label="Grasa" value={day.totals.fatG} goal={day.goal.fatG} unit="g" color="fat" />
        </div>

        <DayCharts day={day} c={c} isToday={date === today} />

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

        <div className="section">Tú</div>
        <ProfileCard />
      </div>
    </div>
  );
}
