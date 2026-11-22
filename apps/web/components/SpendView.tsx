'use client';
// Sección Gasto (dentro de Monitor): cuánto dinero y cuántos tokens se van en la API de Anthropic.
// Se desglosa en cuatro niveles: periodo → día (por horas) → modelo / agente → turno concreto.
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import useSWR from 'swr';
import { AGENT_LABEL, MODELS, modelLabel, type UsageDTO, type UsageSlice } from '@nutrition/shared';
import { fetcher } from '@/lib/api';
import { clock, dayNumber, dec, int, longDate, shortDate, tokens, usd } from '@/lib/format';
import { useColors, type Colors } from '@/lib/theme';

/** Color fijo por modelo (el mismo en el gráfico y en las tablas). */
const MODEL_COLOR: Record<string, keyof Colors> = { 'claude-fable-5-2': 'kcal', 'claude-opus-5-5': 'prot', 'claude-sonnet-5-5': 'carb', 'claude-haiku-5-5': 'fat' };
const colorOf = (model: string, c: Colors) => c[MODEL_COLOR[model] ?? 'muted'];
const allTokens = (s: UsageSlice) => s.inputTokens + s.outputTokens + s.cacheReadTokens + s.cacheWriteTokens;

type Metric = 'cost' | 'tokens';
const PERIODS = [{ days: 1, label: 'Hoy' }, { days: 7, label: '7 días' }, { days: 30, label: '30 días' }, { days: 90, label: '90 días' }];

const Stat = ({ label, value, sub }: { label: string; value: string; sub?: string }) => (
  <div className="card !p-3">
    <div className="text-[12px] font-semibold text-muted">{label}</div>
    <div className="mt-0.5 text-[22px] font-bold leading-tight tabular-nums">{value}</div>
    {sub && <div className="text-[11.5px] text-muted">{sub}</div>}
  </div>
);

const Swatch = ({ color }: { color: string }) => <i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: color }} />;

function Chart({ data, metric, c, onPickDay }: { data: UsageDTO; metric: Metric; c: Colors; onPickDay?: (date: string) => void }) {
  const models = data.byModel.map((m) => m.model);
  const rows = data.series.map((s) => ({
    key: s.key,
    ...Object.fromEntries(models.map((m) => [m, s.byModel[m] ? (metric === 'cost' ? s.byModel[m].costUsd : allTokens(s.byModel[m])) : 0])),
  }));
  const fmt = (v: number) => (metric === 'cost' ? usd(v) : tokens(v));
  const byHour = data.bucket === 'hour';
  const axis = { stroke: c.axis, tick: { fill: c.muted, fontSize: 11 }, tickLine: false };
  return (
    <>
      <div className="mb-1.5 flex flex-wrap gap-x-3.5 text-[12px] text-ink2">
        {models.map((m) => <span key={m}><Swatch color={colorOf(m, c)} />{modelLabel(m)}</span>)}
      </div>
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="18%"
          onClick={(e) => { const key = e?.activeLabel; if (onPickDay && key) onPickDay(String(key)); }} style={{ cursor: onPickDay ? 'pointer' : 'default' }}>
          <CartesianGrid stroke={c.grid} vertical={false} />
          <XAxis dataKey="key" {...axis} minTickGap={14} tickFormatter={(k: string) => (byHour ? `${Number(k)}h` : String(dayNumber(k)))} />
          <YAxis {...axis} width={52} tickFormatter={(v: number) => (metric === 'cost' ? `${dec(v, 2)} $` : tokens(v))} />
          <Tooltip cursor={{ fill: c.grid, opacity: 0.4 }} contentStyle={{ background: c.surface, border: `1px solid ${c.grid}`, borderRadius: 10, fontSize: 12.5 }} labelStyle={{ color: c.ink, fontWeight: 600 }} itemStyle={{ color: c.ink2, padding: 0 }}
            labelFormatter={(k) => (byHour ? `${Number(k)}:00 – ${Number(k)}:59` : shortDate(String(k)))} formatter={(v, name) => [fmt(Number(v)), modelLabel(String(name))]} />
          {models.map((m, i) => <Bar key={m} dataKey={m} stackId="a" fill={colorOf(m, c)} stroke={c.surface} strokeWidth={1} radius={i === models.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false}
            onClick={(d: { payload?: { key?: string } }) => { if (onPickDay && d?.payload?.key) onPickDay(d.payload.key); }} />)}
        </BarChart>
      </ResponsiveContainer>
    </>
  );
}

/** Tabla de desglose: una fila por modelo o por agente, con su parte del total. */
function Breakdown({ rows, total, c }: { rows: ({ label: string; model: string } & UsageSlice)[]; total: number; c: Colors }) {
  return (
    <div className="card overflow-x-auto !p-0">
      <table className="w-full min-w-[640px] text-[13.5px]">
        <thead>
          <tr className="whitespace-nowrap text-left text-[12px] text-muted">
            {['', 'Coste', '% del total', 'Entrada', 'Salida', 'Caché leída', 'Caché escrita', 'Usos'].map((h, i) => <th key={i} className={`px-3 py-2 font-semibold ${i ? 'text-right' : ''}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="whitespace-nowrap border-t border-grid tabular-nums">
              <td className="whitespace-nowrap px-3 py-2 font-semibold"><Swatch color={colorOf(r.model, c)} />{r.label}</td>
              <td className="px-3 py-2 text-right font-semibold">{usd(r.costUsd)}</td>
              <td className="px-3 py-2 text-right">{total ? `${int((r.costUsd / total) * 100)} %` : '—'}</td>
              <td className="px-3 py-2 text-right">{tokens(r.inputTokens)}</td>
              <td className="px-3 py-2 text-right">{tokens(r.outputTokens)}</td>
              <td className="px-3 py-2 text-right">{tokens(r.cacheReadTokens)}</td>
              <td className="px-3 py-2 text-right">{tokens(r.cacheWriteTokens)}</td>
              <td className="px-3 py-2 text-right">{int(r.runs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SpendPanel() {
  const [days, setDays] = useState(30);
  const [day, setDay] = useState<string | null>(null); // día abierto al pulsar una barra
  const [metric, setMetric] = useState<Metric>('cost');
  const c = useColors();
  const query = day ? `from=${day}&to=${day}` : `days=${days}`;
  const { data } = useSWR<UsageDTO>(`/api/usage?${query}`, fetcher, { keepPreviousData: true });

  if (!data) return <div className="text-muted">Cargando…</div>;
  const t = data.totals;
  const single = data.bucket === 'hour';
  const daysWithSpend = data.series.filter((s) => Object.keys(s.byModel).length).length;
  return (
    <>
        <div className="flex flex-wrap items-center gap-2">
          <div className="seg">
            {PERIODS.map((p) => <button key={p.days} aria-pressed={!day && days === p.days} onClick={() => { setDay(null); setDays(p.days); }}>{p.label}</button>)}
          </div>
          <div className="seg">
            <button aria-pressed={metric === 'cost'} onClick={() => setMetric('cost')}>Dinero</button>
            <button aria-pressed={metric === 'tokens'} onClick={() => setMetric('tokens')}>Tokens</button>
          </div>
        </div>
        {day && (
          <div className="flex items-center gap-2 text-[14px]">
            <button className="btn" onClick={() => setDay(null)}>← Volver a {days === 1 ? 'hoy' : `${days} días`}</button>
            <b className="first-letter:uppercase">{longDate(day)}</b>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Gasto" value={usd(t.costUsd)} sub={single ? 'en el día' : daysWithSpend ? `${usd(t.costUsd / daysWithSpend)} por día con uso` : 'sin uso en el periodo'} />
          <Stat label="Mensajes" value={int(data.turnCount)} sub={data.turnCount ? `${usd(t.costUsd / data.turnCount)} de media cada uno` : undefined} />
          <Stat label="Tokens de entrada" value={tokens(t.inputTokens + t.cacheReadTokens + t.cacheWriteTokens)} sub={`${tokens(t.cacheReadTokens)} leídos de caché (más baratos)`} />
          <Stat label="Tokens de salida" value={tokens(t.outputTokens)} sub="lo que escribe el modelo" />
        </div>

        <div className="card">
          <div className="card-title">{metric === 'cost' ? 'Gasto' : 'Tokens'} por {single ? 'hora' : 'día'}, según el modelo</div>
          <div className="card-sub">{single ? 'Hora local del día elegido.' : 'Abre un día en la lista de abajo para verlo por horas, con sus mensajes.'}</div>
          {t.runs ? <Chart data={data} metric={metric} c={c} onPickDay={single ? undefined : setDay} /> : <div className="py-6 text-center text-muted">Sin actividad en este periodo.</div>}
        </div>

        {t.runs > 0 && (
          <>
            {!single && (
              <>
                <div className="section">Por día</div>
                <div className="card !py-1">
                  {data.series.filter((s) => Object.keys(s.byModel).length).reverse().map((s) => {
                    const slices = Object.values(s.byModel);
                    return (
                      <button key={s.key} onClick={() => setDay(s.key)} className="flex w-full items-center gap-2 border-t border-grid py-2.5 text-left text-[13.5px] first:border-t-0">
                        <span className="min-w-0 flex-1 truncate font-semibold first-letter:uppercase">{longDate(s.key)}</span>
                        <span className="w-[76px] flex-none text-right tabular-nums text-ink2">{tokens(slices.reduce((n, x) => n + allTokens(x), 0))}</span>
                        <b className="w-[70px] flex-none text-right tabular-nums">{usd(slices.reduce((n, x) => n + x.costUsd, 0))}</b>
                        <span className="text-muted">›</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div className="section">Por modelo</div>
            <Breakdown c={c} total={t.costUsd} rows={data.byModel.map((m) => ({ ...m, label: modelLabel(m.model) }))} />

            <div className="section">Por agente</div>
            <Breakdown c={c} total={t.costUsd} rows={data.byAgent.map((a) => ({ ...a, label: `${AGENT_LABEL[a.agent] ?? a.agent} · ${modelLabel(a.model)}` }))} />

            <div className="section">Mensajes del periodo</div>
            <div className="card !py-1">
              {data.turns.map((turn) => (
                <div key={turn.turnId} className="flex items-center gap-2 border-t border-grid py-2 text-[13.5px] first:border-t-0">
                  <span className="w-[92px] flex-none tabular-nums text-muted">{single ? clock(turn.at) : `${shortDate(turn.at.slice(0, 10))} ${clock(turn.at)}`}</span>
                  <span className="min-w-0 flex-1 truncate text-ink2">{turn.agents.map((a) => AGENT_LABEL[a] ?? a).join(' · ')}</span>
                  <span className="hidden w-[76px] flex-none text-right tabular-nums text-ink2 sm:block">{tokens(allTokens(turn))}</span>
                  <b className="w-[70px] flex-none text-right tabular-nums">{usd(turn.costUsd)}</b>
                </div>
              ))}
              {data.turns.length === 100 && <div className="border-t border-grid py-2 text-[12.5px] text-muted">Se muestran los 100 más recientes.</div>}
            </div>
          </>
        )}

        <p className="text-[12.5px] text-muted">
          Coste calculado con los tokens que devuelve la API y las tarifas de {MODELS.map((m) => m.label).join(', ')} (entrada / salida por millón:{' '}
          {MODELS.map((m) => `${m.input} / ${m.output} $`).join(' · ')}). La factura real está en la consola de Anthropic; puede diferir en céntimos y tarda unos minutos en actualizarse. Allí aparece como «Claude Code» porque el Agent SDK usa ese motor por dentro.
        </p>
    </>
  );
}
