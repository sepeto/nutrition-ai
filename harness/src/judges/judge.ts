// Jueces: un modelo independiente puntúa (0-10) el trabajo de cada agente especializado con una rúbrica
// en Markdown (harness/judges/<agente>.md). Un meta-juez (Fable por defecto) audita una muestra de esos
// veredictos: ¿está bien puesta la nota? Así se sabe qué modelo rinde en cada tarea Y qué juez es fiable.
// Se ejecutan DESPUÉS de responder al usuario: nunca añaden latencia al chat.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { runs } from '@nutrition/services';
import { JUDGED_AGENTS, type JudgedAgent, type ModelConfig } from '@nutrition/shared';
import { RUBRICS_DIR } from '../config';
import { errMsg, hlog } from '../log';
import { recordRuns, type RecordedRun } from '../observability/recordRuns';
import { score, type TraceNode } from '../observability/tracer';
import { runAgent } from '../runtime/runAgent';

const VERDICT_SCHEMA = {
  type: 'object',
  properties: {
    score: { type: 'number', description: 'Nota de 0 a 10' },
    rationale: { type: 'string', description: 'Justificación en 1-3 frases' },
    improvement: { type: 'string', description: 'Una mejora concreta para el agente (prompt, skill o herramienta). Cadena vacía si no hay nada que mejorar.' },
  },
  required: ['score', 'rationale', 'improvement'],
  additionalProperties: false,
};
const META_SCHEMA = {
  type: 'object',
  properties: {
    agrees: { type: 'boolean', description: 'true si la nota del juez es razonable (±1,5 puntos de la tuya)' },
    score: { type: 'number', description: 'La nota que tú habrías puesto, de 0 a 10' },
    rationale: { type: 'string' },
  },
  required: ['agrees', 'score', 'rationale'],
  additionalProperties: false,
};

const rubric = (name: string) => readFile(path.join(RUBRICS_DIR, `${name}.md`), 'utf8');

/** Salida estructurada del SDK o, si el modelo respondió en texto, el primer objeto JSON que contenga. */
function parseJson<T>(structured: unknown, text: string): T | null {
  if (structured && typeof structured === 'object') return structured as T;
  const m = /\{[\s\S]*\}/.exec(text);
  try {
    return m ? (JSON.parse(m[0]) as T) : null;
  } catch {
    return null;
  }
}

const caseText = (run: RecordedRun, photos: string[]) =>
  `## Encargo que recibió el agente\n${run.stats.input}\n\n` +
  (photos.length ? `## Fotos del turno (ábrelas con Read para comprobar)\n${photos.map((p) => `- ${p}`).join('\n')}\n\n` : '') +
  `## Herramientas que usó\n${run.stats.toolCalls.map((t) => `${t.name}${t.ok ? '' : ' (falló)'}`).join(', ') || 'ninguna'}\n\n` +
  `## Respuesta del agente\n${run.stats.output}`;

export interface JudgeContext {
  turnId: string;
  /** Usuario del turno juzgado: el gasto de los jueces cuenta en su tope diario. */
  userId?: string;
  trace: TraceNode;
  config: ModelConfig;
  /** Rutas absolutas de las fotos del turno (el juez de visión las mira). */
  photos: string[];
  photoDirs: string[];
}

async function judgeOne(run: RecordedRun, agent: JudgedAgent, ctx: JudgeContext): Promise<void> {
  const { judges } = ctx.config;
  const traceId = ctx.trace.traceId;
  const withPhotos = agent === 'food-vision' ? ctx.photos : [];
  const common = { trace: ctx.trace, builtinTools: withPhotos.length ? ['Read'] : [], allowedTools: withPhotos.length ? ['Read'] : [], readableDirs: ctx.photoDirs, readableFiles: ctx.photos, maxTurns: 6, effort: 'medium' as const };
  const theCase = caseText(run, withPhotos);

  const res = await runAgent({ ...common, label: 'judge', model: judges.models[agent], systemPrompt: await rubric(agent), prompt: theCase, outputSchema: VERDICT_SCHEMA });
  await recordRuns(ctx.turnId, res.stats, traceId, ctx.userId);
  const verdict = parseJson<{ score: number; rationale: string; improvement?: string }>(res.structured, res.text);
  if (!verdict || typeof verdict.score !== 'number') {
    hlog.warn({ turnId: ctx.turnId, agent, status: res.ok, text: res.text.slice(0, 300), error: res.error }, 'juez sin veredicto válido');
    return;
  }
  const verdictId = await runs.recordVerdict({ agentRunId: run.runId, judgeModel: judges.models[agent], score: verdict.score, rationale: verdict.rationale, improvement: verdict.improvement?.trim() || null });
  if (traceId) score(traceId, `judge:${agent}`, verdict.score, verdict.rationale);

  if (Math.random() >= judges.metaSampleRate) return;
  const meta = await runAgent({
    ...common, label: 'meta-judge', model: judges.metaModel, systemPrompt: await rubric('meta-judge'), outputSchema: META_SCHEMA,
    prompt: `${theCase}\n\n## Rúbrica que debía aplicar el juez\n${await rubric(agent)}\n\n## Veredicto del juez (${judges.models[agent]})\nNota: ${verdict.score}\nJustificación: ${verdict.rationale}`,
  });
  await recordRuns(ctx.turnId, meta.stats, traceId, ctx.userId);
  const raw = parseJson<{ agrees?: unknown; agree?: unknown; score?: unknown; rationale?: unknown }>(meta.structured, meta.text);
  // Tolerante con los descuidos de formato vistos en producción (`agree` en vez de `agrees`, nota como texto).
  const agrees = raw ? (typeof raw.agrees === 'boolean' ? raw.agrees : typeof raw.agree === 'boolean' ? raw.agree : undefined) : undefined;
  const m = raw && agrees !== undefined ? { agrees, score: Number(raw.score), rationale: String(raw.rationale ?? '') } : null;
  if (!m || !Number.isFinite(m.score)) {
    hlog.warn({ turnId: ctx.turnId, agent, text: meta.text.slice(0, 300), error: meta.error }, 'meta-juez sin veredicto válido');
    return;
  }
  await runs.recordMetaVerdict(verdictId, { metaModel: judges.metaModel, metaAgrees: m.agrees, metaScore: m.score, metaRationale: m.rationale });
  if (traceId) score(traceId, `meta-judge:${agent}`, m.agrees ? 1 : 0, m.rationale);
}

/**
 * ¿Se juzga este turno? Los que tienen algún fallo, siempre (son pocos y los que más enseñan); el resto, según el
 * muestreo configurado, CON o sin foto: desde el 28-11-2026 las fotos ya no se juzgan todas (eran un tercio de los
 * turnos y la evaluación costaba más que el trabajo).
 */
export const shouldJudge = (failed: boolean, sampleRate: number, random = Math.random()): boolean => failed || random < sampleRate;

/** Evalúa las ejecuciones de un turno según la configuración (activado, muestreo, modelos). No lanza errores. */
export async function judgeRuns(recorded: RecordedRun[], ctx: JudgeContext): Promise<void> {
  if (!ctx.config.judges.enabled) return;
  // Se decide por TURNO, no por agente: o se juzga el turno entero o nada.
  const failed = recorded.some((r) => r.stats.status !== 'OK' || r.stats.toolCalls.some((t) => !t.ok));
  if (!shouldJudge(failed, ctx.config.judges.sampleRate)) return;
  for (const run of recorded) {
    const agent = JUDGED_AGENTS.find((a) => a === run.stats.agent);
    if (!agent || run.stats.status !== 'OK') continue;
    await judgeOne(run, agent, ctx).catch((e) => hlog.error({ turnId: ctx.turnId, agent, err: errMsg(e) }, 'el juez falló'));
  }
}
