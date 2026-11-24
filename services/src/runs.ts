// Registro de ejecuciones de agentes y veredictos de jueces. Es la base del panel de eficacia y de
// la pestaña de observabilidad; Langfuse guarda la traza detallada, esto guarda los números.
import { prisma, type Prisma } from '@nutrition/database';
import type { AgentRunDTO, EfficacyDTO, EvaluationDTO, EvaluationsDTO } from '@nutrition/shared';
import { emitChange } from './events';

export interface RunRecord {
  turnId: string;
  agent: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
  latencyMs: number;
  toolCalls?: { name: string; ms: number; ok: boolean }[];
  status?: 'OK' | 'ERROR';
  error?: string;
  inputSummary?: string;
  outputSummary?: string;
  traceId?: string;
}

const clip = (s: string | undefined, n = 4000) => (s && s.length > n ? `${s.slice(0, n)}…` : s);

export async function recordRun(r: RunRecord): Promise<string> {
  const row = await prisma.agentRun.create({
    data: { ...r, inputSummary: clip(r.inputSummary), outputSummary: clip(r.outputSummary), error: clip(r.error, 1000), toolCalls: r.toolCalls as Prisma.InputJsonValue },
  });
  emitChange('runs');
  return row.id;
}

export async function recordVerdict(v: { agentRunId: string; judgeModel: string; score: number; rationale: string; improvement?: string | null }): Promise<string> {
  const row = await prisma.judgeVerdict.create({ data: v });
  emitChange('runs');
  return row.id;
}

export async function recordMetaVerdict(verdictId: string, m: { metaModel: string; metaAgrees: boolean; metaScore: number; metaRationale: string }): Promise<void> {
  await prisma.judgeVerdict.update({ where: { id: verdictId }, data: m });
  emitChange('runs');
}

export async function getRun(id: string) {
  return prisma.agentRun.findUnique({ where: { id } });
}

export async function listRuns(opts: { limit?: number; traceBaseUrl?: string } = {}): Promise<AgentRunDTO[]> {
  const rows = await prisma.agentRun.findMany({ orderBy: { createdAt: 'desc' }, take: opts.limit ?? 80, include: { verdicts: true } });
  return rows.map((r) => ({
    id: r.id, turnId: r.turnId, agent: r.agent, model: r.model,
    inputTokens: r.inputTokens, outputTokens: r.outputTokens, cacheReadTokens: r.cacheReadTokens,
    costUsd: r.costUsd, latencyMs: r.latencyMs, status: r.status, error: r.error,
    inputSummary: r.inputSummary, outputSummary: r.outputSummary,
    toolCalls: (r.toolCalls as AgentRunDTO['toolCalls'] | null) ?? [],
    traceUrl: r.traceId && opts.traceBaseUrl ? `${opts.traceBaseUrl}/${r.traceId}` : null,
    createdAt: r.createdAt.toISOString(),
    verdicts: r.verdicts.map((v) => ({ judgeModel: v.judgeModel, score: v.score, rationale: v.rationale, improvement: v.improvement, metaModel: v.metaModel, metaAgrees: v.metaAgrees, metaScore: v.metaScore, metaRationale: v.metaRationale })),
  }));
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Eficacia por agente y modelo en los últimos `days` días. */
export async function getEfficacy(days = 30): Promise<EfficacyDTO> {
  const since = new Date(Date.now() - days * 864e5);
  const [runs, meals, corrected] = await Promise.all([
    prisma.agentRun.findMany({ where: { createdAt: { gte: since } }, include: { verdicts: true } }),
    prisma.meal.count({ where: { createdAt: { gte: since } } }),
    prisma.meal.count({ where: { createdAt: { gte: since }, corrections: { some: {} } } }),
  ]);
  const groups = new Map<string, typeof runs>();
  for (const r of runs) {
    if (r.agent === 'judge' || r.agent === 'meta-judge') continue;
    const k = `${r.agent}|${r.model}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const verdicts = runs.flatMap((r) => r.verdicts);
  const byJudge = new Map<string, typeof verdicts>();
  for (const v of verdicts) byJudge.set(v.judgeModel, [...(byJudge.get(v.judgeModel) ?? []), v]);

  return {
    totals: {
      evaluated: verdicts.length, avgScore: avg(verdicts.map((v) => v.score)),
      costUsd: runs.reduce((s, r) => s + r.costUsd, 0), runs: runs.length, mealsLogged: meals, mealsCorrected: corrected,
    },
    byAgentModel: [...groups.entries()].map(([k, rs]) => {
      const [agent, model] = k.split('|') as [string, string];
      return {
        agent, model, runs: rs.length,
        avgScore: avg(rs.flatMap((r) => r.verdicts.map((v) => v.score))),
        avgCostUsd: avg(rs.map((r) => r.costUsd)) ?? 0,
        avgLatencyMs: Math.round(avg(rs.map((r) => r.latencyMs)) ?? 0),
      };
    }),
    judges: [...byJudge.entries()].map(([judgeModel, vs]) => {
      const reviewed = vs.filter((v) => v.metaAgrees !== null);
      return { judgeModel, reviewed: reviewed.length, agreement: reviewed.length ? reviewed.filter((v) => v.metaAgrees).length / reviewed.length : null };
    }),
  };
}

/**
 * Evaluaciones de los últimos `days` días: resumen por agente y lista de veredictos (los peores primero si
 * `maxScore` filtra, si no los más recientes). Excluye las ejecuciones de jueces y meta-jueces.
 */
export async function getEvaluations(opts: { days?: number; agent?: string; maxScore?: number; limit?: number } = {}): Promise<EvaluationsDTO> {
  const days = opts.days ?? 30;
  const since = new Date(Date.now() - days * 864e5);
  const middle = new Date(Date.now() - (days / 2) * 864e5);
  const runs = await prisma.agentRun.findMany({
    where: { createdAt: { gte: since }, agent: { notIn: ['judge', 'meta-judge', 'recovered'] } },
    include: { verdicts: { orderBy: { createdAt: 'desc' } } },
    orderBy: { createdAt: 'desc' },
  });

  const byAgent = new Map<string, typeof runs>();
  for (const r of runs) byAgent.set(r.agent, [...(byAgent.get(r.agent) ?? []), r]);
  const summary = [...byAgent.entries()].map(([agent, rs]) => {
    const vs = rs.flatMap((r) => r.verdicts.map((v) => ({ ...v, at: r.createdAt })));
    const recent = avg(vs.filter((v) => v.at >= middle).map((v) => v.score));
    const older = avg(vs.filter((v) => v.at < middle).map((v) => v.score));
    const reviewed = vs.filter((v) => v.metaAgrees !== null);
    return {
      agent, runs: rs.length, evaluated: vs.length,
      avgScore: avg(vs.map((v) => v.score)),
      trend: recent !== null && older !== null ? recent - older : null,
      low: vs.filter((v) => v.score <= 6).length,
      metaReviewed: reviewed.length,
      metaAgreement: reviewed.length ? reviewed.filter((v) => v.metaAgrees).length / reviewed.length : null,
      lastImprovement: vs.find((v) => v.improvement)?.improvement ?? null,
    };
  }).sort((a, b) => b.runs - a.runs);

  let verdicts: EvaluationDTO[] = runs
    .filter((r) => !opts.agent || r.agent === opts.agent)
    .flatMap((r) => r.verdicts.map((v) => ({
      id: v.id, createdAt: v.createdAt.toISOString(), turnId: r.turnId, agent: r.agent, model: r.model,
      judgeModel: v.judgeModel, score: v.score, rationale: v.rationale, improvement: v.improvement,
      metaModel: v.metaModel, metaAgrees: v.metaAgrees, metaScore: v.metaScore, metaRationale: v.metaRationale,
      input: r.inputSummary,
    })));
  if (opts.maxScore !== undefined) verdicts = verdicts.filter((v) => v.score <= opts.maxScore!).sort((a, b) => a.score - b.score);
  return { days, byAgent: summary, verdicts: verdicts.slice(0, opts.limit ?? 100) };
}
