// Gasto en la API de Anthropic: tokens y dinero por periodo, modelo, agente y turno.
// Sale de la tabla AgentRun (una fila por ejecución de agente o juez), agrupada aquí sin LLM.
import { prisma } from '@nutrition/database';
import type { UsageDTO, UsageSlice } from '@nutrition/shared';
import { addDays, localParts, today } from './time';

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
  const to = opts.to ?? today(timezone);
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
