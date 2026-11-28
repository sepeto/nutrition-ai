// Gasto en la API de Anthropic: tokens y dinero por periodo, modelo, agente y turno.
// Sale de la tabla AgentRun (una fila por ejecución de agente o juez), agrupada aquí sin LLM.
import { prisma } from '@nutrition/database';
import type { UsageDTO, UsageSlice } from '@nutrition/shared';
import { addDays, localParts, nutritionDay, today } from './time';

const empty = (): UsageSlice => ({ costUsd: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, runs: 0 });
type Row = { costUsd: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number };
function add(s: UsageSlice, r: Row): UsageSlice {
  s.costUsd += r.costUsd;
  s.inputTokens += r.inputTokens;
  s.outputTokens += r.outputTokens;
  s.cacheReadTokens += r.cacheReadTokens;
  s.cacheWriteTokens += r.cacheWriteTokens;
  s.runs += 1;
  return s;
}
const bump = <K>(map: Map<K, UsageSlice>, key: K, r: Row) => void map.set(key, add(map.get(key) ?? empty(), r));

/**
 * Gasto entre dos fechas locales (incluidas). Si es un solo día se trocea por horas; si no, por días.
 * Los días u horas sin gasto también salen (a cero) para que el gráfico no tenga huecos engañosos.
 */
export async function getUsage(timezone: string, opts: { from?: string; to?: string; days?: number } = {}): Promise<UsageDTO> {
  // Día de calendario, no día nutricional: las filas se agrupan por su fecha local, y con `today()` (que hasta las
  // 7:00 es «ayer») el gasto de madrugada no aparecía hasta el día siguiente.
  const to = opts.to ?? localParts(new Date(), timezone).date;
  const from = opts.from ?? addDays(to, -((opts.days ?? 30) - 1));
  const byHour = from === to;
  // Margen de un día por cada lado: el filtro exacto se hace después, ya en hora local.
  const rows = await prisma.agentRun.findMany({
    where: { createdAt: { gte: new Date(`${addDays(from, -1)}T00:00:00Z`), lte: new Date(`${addDays(to, 2)}T00:00:00Z`) } },
    orderBy: { createdAt: 'asc' },
  });

  const totals = empty();
  const buckets = new Map<string, Map<string, UsageSlice>>();
  if (byHour) for (let h = 0; h < 24; h++) buckets.set(String(h).padStart(2, '0'), new Map());
  else for (let d = from; d <= to; d = addDays(d, 1)) buckets.set(d, new Map());
  const byModel = new Map<string, UsageSlice>();
  const byAgent = new Map<string, UsageSlice>();
  const turns = new Map<string, { at: string; agents: Set<string>; slice: UsageSlice }>();

  for (const r of rows) {
    const local = localParts(r.createdAt, timezone);
    if (local.date < from || local.date > to) continue;
    add(totals, r);
    const key = byHour ? String(Math.floor(local.minutes / 60)).padStart(2, '0') : local.date;
    bump(buckets.get(key)!, r.model, r);
    bump(byModel, r.model, r);
    bump(byAgent, `${r.agent}|${r.model}`, r);
    const t = turns.get(r.turnId) ?? { at: r.createdAt.toISOString(), agents: new Set<string>(), slice: empty() };
    t.agents.add(r.agent);
    add(t.slice, r);
    turns.set(r.turnId, t);
  }

  const byCost = (a: UsageSlice, b: UsageSlice) => b.costUsd - a.costUsd;
  return {
    from, to, bucket: byHour ? 'hour' : 'day', totals, turnCount: turns.size,
    series: [...buckets.entries()].map(([key, models]) => ({ key, byModel: Object.fromEntries(models) })),
    byModel: [...byModel.entries()].map(([model, s]) => ({ model, ...s })).sort(byCost),
    byAgent: [...byAgent.entries()].map(([k, s]) => ({ agent: k.split('|')[0]!, model: k.split('|')[1]!, ...s })).sort(byCost),
    turns: [...turns.entries()].map(([turnId, t]) => ({ turnId, at: t.at, agents: [...t.agents], ...t.slice })).reverse().slice(0, 100),
  };
}

/** Tope por defecto: 1 $ por persona y día (un día normal ronda 0,55 $ antes de jueces). */
export const DEFAULT_DAILY_BUDGET_USD = 1;
/** Tope de gasto por persona y día (USD). `DAILY_BUDGET_USD=0` lo desactiva. */
export const dailyBudgetUsd = (env: NodeJS.ProcessEnv = process.env): number => {
  const v = Number(env.DAILY_BUDGET_USD ?? DEFAULT_DAILY_BUDGET_USD);
  return Number.isFinite(v) && v >= 0 ? v : DEFAULT_DAILY_BUDGET_USD;
};

export interface BudgetStatus {
  spentUsd: number;
  limitUsd: number;
  /** Ha llegado al tope: hoy no se atienden más mensajes suyos. */
  blocked: boolean;
  /** Ha pasado de la mitad: se ahorra en lo prescindible (jueces) para que el tope le dure el día. */
  saving: boolean;
}

/**
 * Lo que un usuario lleva gastado hoy (agentes, jueces y aprendizaje) frente a su tope.
 * «Hoy» es su día nutricional (de 7:00 a 7:00 en su zona horaria), el mismo que usa el resto de la app.
 */
export async function budgetStatus(userId: string, timezone: string, limitUsd = dailyBudgetUsd()): Promise<BudgetStatus> {
  const day = today(timezone);
  const rows = await prisma.agentRun.findMany({
    where: { userId, createdAt: { gte: new Date(Date.now() - 36 * 3600_000) } },
    select: { costUsd: true, createdAt: true },
  });
  const spentUsd = rows.filter((r) => nutritionDay(r.createdAt, timezone).date === day).reduce((sum, r) => sum + r.costUsd, 0);
  const on = limitUsd > 0;
  return { spentUsd, limitUsd, blocked: on && spentUsd >= limitUsd, saving: on && spentUsd >= limitUsd / 2 };
}
