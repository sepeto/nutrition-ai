// Mapa de un turno: los pasos que se dieron (agentes, llamadas al modelo, herramientas, jueces) y cómo se
// encadenan. El harness escribe un paso al cerrarse cada nodo de la traza; aquí se leen y se les cuelgan
// las notas de los jueces. Los turnos anteriores a esta tabla se reconstruyen con `AgentRun` (menos detalle).
import { prisma } from '@nutrition/database';
import type { TurnListItemDTO, TurnMapDTO, TurnStepDTO, TurnStepKind } from '@nutrition/shared';
import { emitChange } from './events';

export interface StepRecord {
  id: string;
  turnId: string;
  parentId: string | null;
  kind: string;
  name: string;
  model?: string | null;
  input?: string | null;
  output?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  costUsd?: number;
  startedAt: Date;
  durationMs: number;
  ok: boolean;
}

const clip = (s: string | null | undefined, n = 20000) => (s && s.length > n ? `${s.slice(0, n)}…` : s ?? null);
const JUDGES = new Set(['judge', 'meta-judge']);

export async function recordStep(r: StepRecord): Promise<void> {
  await prisma.traceStep.create({ data: { ...r, input: clip(r.input), output: clip(r.output) } });
  // Solo los pasos gruesos avisan a la web; las llamadas al modelo y herramientas serían decenas de avisos por turno.
  if (r.kind === 'turn' || r.kind === 'agent' || r.kind === 'evaluator') emitChange('runs');
}

const runsOf = (turnIds: string[]) =>
  prisma.agentRun.findMany({ where: { turnId: { in: turnIds } }, include: { verdicts: { orderBy: { createdAt: 'asc' } } }, orderBy: { createdAt: 'asc' } });
type RunRow = Awaited<ReturnType<typeof runsOf>>[number];

/** Texto del usuario y respuesta de un turno, sacados del chat (para turnos sin pasos guardados). */
async function chatTextOf(turnId: string): Promise<{ userText: string | null; reply: string | null }> {
  const answer = await prisma.chatMessage.findFirst({ where: { turnId, role: 'ASSISTANT' }, orderBy: { createdAt: 'asc' } });
  if (!answer) return { userText: null, reply: null };
  const question = await prisma.chatMessage.findFirst({ where: { userId: answer.userId, role: 'USER', createdAt: { lte: answer.createdAt } }, orderBy: { createdAt: 'desc' } });
  return { userText: question?.text ?? null, reply: answer.text };
}

const turnDuration = (rs: RunRow[]) => Math.max(0, ...rs.filter((r) => !JUDGES.has(r.agent)).map((r) => r.latencyMs));

/** Últimos turnos con agentes, del más reciente al más antiguo. */
export async function listTurns(limit = 30): Promise<TurnListItemDTO[]> {
  const recent = await prisma.agentRun.findMany({ orderBy: { createdAt: 'desc' }, take: limit * 8, select: { turnId: true } });
  const ids = [...new Set(recent.map((r) => r.turnId))].slice(0, limit);
  const [rows, roots] = await Promise.all([runsOf(ids), prisma.traceStep.findMany({ where: { turnId: { in: ids }, kind: 'turn' } })]);
  const out: TurnListItemDTO[] = [];
  for (const id of ids) {
    const rs = rows.filter((r) => r.turnId === id);
    const root = roots.find((s) => s.turnId === id);
    const first = rs[0]!;
    out.push({
      turnId: id,
      startedAt: (root?.startedAt ?? new Date(first.createdAt.getTime() - first.latencyMs)).toISOString(),
      userText: root ? root.input ?? '' : (await chatTextOf(id)).userText,
      costUsd: rs.reduce((s, r) => s + r.costUsd, 0),
      durationMs: root?.durationMs || turnDuration(rs),
      agents: [...new Set(rs.map((r) => r.agent))],
      hasMap: Boolean(root),
      ok: rs.every((r) => r.status === 'OK'),
    });
  }
  return out;
}

const emptyStep = (s: Partial<TurnStepDTO> & Pick<TurnStepDTO, 'id' | 'kind' | 'name'>): TurnStepDTO => ({
  parentId: null, model: null, input: null, output: null, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0,
  costUsd: 0, startMs: 0, durationMs: 0, ok: true, target: null, verdict: null, ...s,
});

/** `asMeta`: la nota que puso el meta-juez, no la del juez. */
const verdictOf = (v: RunRow['verdicts'][number] | undefined, asMeta = false) =>
  v ? { score: asMeta && v.metaScore !== null ? v.metaScore : v.score, rationale: v.rationale, judgeModel: v.judgeModel, metaAgrees: v.metaAgrees, metaRationale: v.metaRationale } : null;

/** Empareja cada paso de agente o juez con su fila `AgentRun` (mismo nombre, por orden de ejecución). */
function matchRuns(steps: TurnStepDTO[], rs: RunRow[]): Map<string, RunRow> {
  const pool = new Map<string, RunRow[]>();
  for (const r of rs) pool.set(r.agent, [...(pool.get(r.agent) ?? []), r]);
  const out = new Map<string, RunRow>();
  for (const s of steps) {
    if (s.kind !== 'agent' && s.kind !== 'evaluator') continue;
    const run = pool.get(s.name)?.shift();
    if (run) out.set(s.id, run);
  }
  return out;
}

/**
 * El SDK no enseña una a una todas las llamadas al modelo: la respuesta final de un subagente y las llamadas
 * internas del motor (p. ej. Haiku) no aparecen. Para que el mapa cuadre con lo que de verdad se gastó, cada
 * agente recibe un paso «resto» con la diferencia entre su `AgentRun` (cifra real del SDK) y lo que sí se vio.
 */
function addRemainders(steps: TurnStepDTO[], runOf: Map<string, RunRow>): void {
  for (const s of [...steps]) {
    const run = runOf.get(s.id);
    if (!run) continue;
    const kids = steps.filter((c) => c.parentId === s.id);
    const gens = kids.filter((c) => c.kind === 'generation');
    const sum = (k: 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens' | 'costUsd') => gens.reduce((a, g) => a + g[k], 0);
    const cost = run.costUsd - sum('costUsd');
    if (cost < Math.max(0.0005, 0.03 * run.costUsd)) continue; // diferencias de redondeo: no merecen un paso
    const lastEnd = Math.max(s.startMs, ...kids.map((c) => c.startMs + c.durationMs));
    steps.push(emptyStep({
      id: `${s.id}-rest`, parentId: s.id, kind: 'generation', name: 'rest', model: run.model,
      output: s.kind === 'agent' && s.parentId && gens.length ? s.output : null,
      inputTokens: Math.max(0, run.inputTokens - sum('inputTokens')), outputTokens: Math.max(0, run.outputTokens - sum('outputTokens')),
      cacheReadTokens: Math.max(0, run.cacheReadTokens - sum('cacheReadTokens')), cacheWriteTokens: Math.max(0, run.cacheWriteTokens - sum('cacheWriteTokens')),
      costUsd: cost, startMs: lastEnd, durationMs: Math.max(0, s.startMs + s.durationMs - lastEnd),
    }));
  }
}

/** Cuelga de cada agente su veredicto, y de cada juez/meta-juez el agente que evaluó (por orden de ejecución). */
function attachVerdicts(steps: TurnStepDTO[], rs: RunRow[]): void {
  const pool = new Map<string, RunRow[]>();
  for (const r of rs) if (!JUDGES.has(r.agent)) pool.set(r.agent, [...(pool.get(r.agent) ?? []), r]);
  for (const s of steps) if (s.kind === 'agent') s.verdict = verdictOf(pool.get(s.name)?.shift()?.verdicts[0]);

  const judged = rs.flatMap((r) => r.verdicts.map((v) => ({ agent: r.agent, v }))).sort((a, b) => a.v.createdAt.getTime() - b.v.createdAt.getTime());
  const metas = judged.filter((j) => j.v.metaModel);
  for (const [name, list] of [['judge', judged], ['meta-judge', metas]] as const) {
    steps.filter((s) => s.kind === 'evaluator' && s.name === name).forEach((s, i) => {
      s.target = list[i]?.agent ?? null;
      s.verdict = verdictOf(list[i]?.v, name === 'meta-judge');
    });
  }
}

/** Turno antiguo, sin pasos guardados: se reconstruye con agentes, sus herramientas y sus jueces. */
function fromRuns(rs: RunRow[]): { steps: TurnStepDTO[]; t0: Date } {
  const start = (r: RunRow) => r.createdAt.getTime() - r.latencyMs;
  const t0 = Math.min(...rs.map(start));
  const steps: TurnStepDTO[] = [emptyStep({ id: 'turn', kind: 'turn', name: 'turn', durationMs: turnDuration(rs) })];
  const main = rs.find((r) => !JUDGES.has(r.agent));
  for (const r of rs) {
    const isJudge = JUDGES.has(r.agent);
    const parentId = isJudge || r === main || !main ? 'turn' : `run-${main.id}`;
    const startMs = start(r) - t0;
    steps.push(emptyStep({
      id: `run-${r.id}`, parentId, kind: isJudge ? 'evaluator' : 'agent', name: r.agent, model: r.model,
      input: r.inputSummary, output: r.outputSummary ?? r.error, inputTokens: r.inputTokens, outputTokens: r.outputTokens,
      cacheReadTokens: r.cacheReadTokens, cacheWriteTokens: r.cacheWriteTokens, costUsd: r.costUsd,
      startMs, durationMs: r.latencyMs, ok: r.status === 'OK',
    }));
    let at = startMs;
    ((r.toolCalls as { name: string; ms: number; ok: boolean }[] | null) ?? []).forEach((t, i) => {
      steps.push(emptyStep({ id: `run-${r.id}-t${i}`, parentId: `run-${r.id}`, kind: 'tool', name: t.name.replace(/^mcp__[^_]+__/, ''), startMs: at, durationMs: t.ms, ok: t.ok }));
      at += t.ms;
    });
  }
  return { steps, t0: new Date(t0) };
}

export async function getTurnMap(turnId: string, traceBaseUrl?: string): Promise<TurnMapDTO | null> {
  const [rows, rs] = await Promise.all([prisma.traceStep.findMany({ where: { turnId }, orderBy: { startedAt: 'asc' } }), runsOf([turnId])]);
  if (!rows.length && !rs.length) return null;

  let steps: TurnStepDTO[];
  let t0: Date;
  let userText: string | null = null;
  let reply: string | null = null;
  if (rows.length) {
    const root = rows.find((r) => r.kind === 'turn') ?? rows[0]!;
    t0 = root.startedAt;
    userText = root.input;
    reply = root.output;
    steps = rows.map((r) => emptyStep({
      id: r.id, parentId: r.parentId, kind: r.kind as TurnStepKind, name: r.name, model: r.model, input: r.input, output: r.output,
      inputTokens: r.inputTokens, outputTokens: r.outputTokens, cacheReadTokens: r.cacheReadTokens, cacheWriteTokens: r.cacheWriteTokens,
      costUsd: r.costUsd, startMs: r.startedAt.getTime() - t0.getTime(), durationMs: r.durationMs, ok: r.ok,
    }));
    addRemainders(steps, matchRuns(steps, rs));
  } else {
    ({ steps, t0 } = fromRuns(rs));
  }
  if (!userText || !reply) {
    const c = await chatTextOf(turnId);
    userText ||= c.userText;
    reply ||= c.reply;
  }
  attachVerdicts(steps, rs);
  const traceId = rs.find((r) => r.traceId)?.traceId;
  return {
    turnId, startedAt: t0.toISOString(), userText, reply, source: rows.length ? 'steps' : 'runs',
    costUsd: rs.reduce((s, r) => s + r.costUsd, 0),
    durationMs: Math.max(0, ...steps.map((s) => s.startMs + s.durationMs)),
    steps,
    traceUrl: traceId && traceBaseUrl ? `${traceBaseUrl}/${traceId}` : null,
  };
}
