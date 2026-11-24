// Un turno de chat de principio a fin. Es la entrada principal del harness.
//
//   mensaje + fotos ─▶ orquestador ─▶ (food-vision | nutrition-coach) ─▶ herramientas ─▶ respuesta
//                                                        │
//                         después, sin bloquear ─────────┴─▶ jueces ─▶ meta-juez ─▶ pasada de aprendizaje
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { settings, time, users } from '@nutrition/services';
import type { AgentStamp, Artifact, ChatMessageDTO } from '@nutrition/shared';
import { agentMode } from './config';
import { judgeRuns } from './judges/judge';
import { errMsg, hlog } from './log';
import { maybeRunLearningPass } from './learningPass';
import { mockChatTurn } from './mock';
import { recordRuns } from './observability/recordRuns';
import { flushTraces, withTrace } from './observability/tracer';
import { loadAgentDefinitions, type Effort } from './runtime/agentDefs';
import { runAgent } from './runtime/runAgent';
import { createNutritionServer, type ToolContext } from './tools/nutritionServer';

export interface TurnPhoto {
  /** Clave en el almacén de imágenes. */
  key: string;
  /** Ruta absoluta que el agente de visión puede abrir con Read. */
  absPath: string;
}

export interface ChatTurnInput {
  userId: string;
  text: string;
  photos: TurnPhoto[];
  /** Mensajes anteriores (sin el actual), en orden cronológico. */
  history: ChatMessageDTO[];
  onStatus?: (agent: string, text: string) => void;
  onArtifact?: (a: Artifact) => void;
  /** Solo para evals: cambia modelo o razonamiento de algún agente y permite saltarse los jueces. */
  overrides?: { models?: Record<string, string>; effort?: Record<string, Effort>; judges?: boolean };
}

export interface ChatTurnResult {
  turnId: string;
  text: string;
  artifacts: Artifact[];
  agents: AgentStamp[];
  ok: boolean;
}

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const HISTORY_TURNS = 10;

/** El contexto del turno va en el prompt, no en la sesión del SDK: el backend no guarda estado entre turnos. */
function buildPrompt(input: ChatTurnInput, timezone: string): string {
  const now = time.localParts(new Date(), timezone);
  const weekday = WEEKDAYS[new Date(`${now.date}T12:00:00Z`).getUTCDay()];
  const hh = String(Math.floor(now.minutes / 60)).padStart(2, '0');
  const mm = String(now.minutes % 60).padStart(2, '0');
  const history = input.history.slice(-HISTORY_TURNS).map((m) => {
    const cards = m.artifacts.filter((a) => a.type === 'meal').map((a) => ` [tarjeta de comida meal_id=${a.mealId}]`).join('');
    const photos = m.photoUrls.length ? ' [adjuntó foto]' : '';
    return `${m.role === 'USER' ? 'Usuario' : 'Asistente'}: ${m.text}${photos}${cards}`;
  });
  return [
    '<contexto>',
    `Ahora: ${weekday} ${now.date} ${hh}:${mm} (${timezone}).`,
    input.photos.length ? `Fotos adjuntas a este mensaje:\n${input.photos.map((p) => `- ${p.absPath}`).join('\n')}` : 'Este mensaje no trae fotos.',
    '</contexto>',
    history.length ? `<conversacion_reciente>\n${history.join('\n')}\n</conversacion_reciente>` : '',
    `<mensaje_del_usuario>\n${input.text || '(solo foto, sin texto)'}\n</mensaje_del_usuario>`,
  ].filter(Boolean).join('\n\n');
}

export async function runChatTurn(input: ChatTurnInput): Promise<ChatTurnResult> {
  if (agentMode() === 'mock') return mockChatTurn(input);

  const turnId = randomUUID();
  const [stored, user] = await Promise.all([settings.getModelConfig(), users.getUser(input.userId)]);
  const config = input.overrides?.models ? { ...stored, agents: { ...stored.agents, ...input.overrides.models } } : stored;
  const ctx: ToolContext = {
    userId: input.userId, isAdmin: user.isAdmin, turnId, timezone: user.timezone,
    photos: new Map(input.photos.map((p) => [p.absPath, p.key])),
    artifacts: [], onArtifact: input.onArtifact, studiedCorrections: [],
  };
  const { server, toolNames } = createNutritionServer(ctx);
  const photoDirs = [...new Set(input.photos.map((p) => path.dirname(p.absPath)))];
  const prompt = buildPrompt(input, user.timezone);
  const traceBody = { name: 'chat-turn', turnId, userId: input.userId, sessionId: time.today(user.timezone), input: input.text, tags: [input.photos.length ? 'foto' : 'texto'] };

  return withTrace(traceBody, async (trace) => {
    input.onStatus?.('orchestrator', 'pensando');
    const result = await runAgent({
      label: 'orchestrator', mainAgent: 'orchestrator', model: config.agents.orchestrator, effort: 'low',
      agents: await loadAgentDefinitions(config.agents, input.overrides?.effort),
      prompt, mcpServers: { nutrition: server },
      builtinTools: ['Read', 'Agent', 'Skill'], allowedTools: ['Read', 'Agent', 'Skill', ...toolNames],
      readableDirs: photoDirs, readableFiles: input.photos.map((p) => p.absPath), loadProject: true, maxTurns: 30, trace, onStatus: input.onStatus,
    });

    const text = result.ok && result.text ? result.text : 'No he podido completar la respuesta. Inténtalo de nuevo en un momento.';
    trace.end({ output: text, metadata: { turnId, costUsd: result.totalCostUsd, error: result.error } });
    const recorded = await recordRuns(turnId, result.stats, trace.traceId);
    if (!result.ok) hlog.error({ turnId, userId: input.userId, error: result.error, agents: result.stats.map((s) => `${s.agent}:${s.status}`) }, 'turno sin respuesta válida del orquestador');
    for (const s of result.stats) {
      const failed = s.toolCalls.filter((t) => !t.ok).map((t) => t.name.replace('mcp__nutrition__', ''));
      if (s.status === 'ERROR' || failed.length) hlog.warn({ turnId, agent: s.agent, status: s.status, error: s.error, failedTools: failed }, 'agente con fallos en el turno');
    }

    // Trabajo posterior: no bloquea la respuesta al usuario.
    void (async () => {
      if (input.overrides?.judges !== false) await judgeRuns(recorded, { turnId, trace, config, photos: input.photos.map((p) => p.absPath), photoDirs });
      await maybeRunLearningPass(input.userId);
      await flushTraces();
    })().catch((e) => hlog.error({ turnId, err: errMsg(e) }, 'fallo en el trabajo posterior al turno (jueces, aprendizaje o trazas)'));

    return {
      turnId, text, artifacts: ctx.artifacts, ok: result.ok,
      agents: result.stats.map((s) => ({ agent: s.agent, model: s.model })),
    };
  });
}
