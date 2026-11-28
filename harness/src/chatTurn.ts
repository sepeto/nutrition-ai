// Un turno de chat de principio a fin. Es la entrada principal del harness.
//
//   [fotos ─▶ food-vision SIEMPRE, con el texto del mismo mensaje como especificación]
//      ─▶ orquestador ─▶ (food-research | nutrition-coach) ─▶ herramientas ─▶ respuesta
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
import { runAgent, type RunResult } from './runtime/runAgent';
import { createNutritionServer, toolName, type ToolContext } from './tools/nutritionServer';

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
  /** Fotos de mensajes anteriores recientes que el agente puede volver a abrir si el usuario se refiere a ellas. */
  recentPhotos?: (TurnPhoto & { minutesAgo: number })[];
  onStatus?: (agent: string, text: string) => void;
  onArtifact?: (a: Artifact) => void;
  /** Cambia modelo o razonamiento de algún agente (solo evals) y permite saltarse los jueces (evals, o usuario cerca de su tope diario). */
  overrides?: { models?: Record<string, string>; effort?: Record<string, Effort>; judges?: boolean };
}

export interface ChatTurnResult {
  turnId: string;
  text: string;
  artifacts: Artifact[];
  agents: AgentStamp[];
  ok: boolean;
}

/** Cuánto razonar y cuántas vueltas dar, según el tipo de turno. Lo decide el código, no el modelo. */
export interface TurnPlan {
  kind: 'photo' | 'correction' | 'coach' | 'multi' | 'simple';
  effort: Effort;
  maxTurns: number;
}

const CORRECTION_RE = /\b(eran?|no era|quita|qu[ií]tale|cambia|corrige|borra|elimina|en vez de|sobra|faltaba|a[ñn]ade|a[ñn]ádele|la mitad|el doble|me equivoqu[eé])\b/i;
const COACH_RE = /\?|\b(c[oó]mo voy|qu[eé] (como|ceno|desayuno|me falta)|balance|semana|resumen|progres|avance|consejo|recomi[eé]nd|prop[oó]n|objetivo|deber[ií]a)/i;

/**
 * Clasifica el turno para fijar razonamiento y vueltas. Las fotos, las correcciones y el coach piensan más.
 * Vueltas ajustadas el 28-11-2026 con lo medido (92 turnos: el orquestador usó como mucho 9 herramientas, mediana 2):
 * dejan margen sobre el máximo visto y cortan antes un bucle. Los subagentes tienen su propio tope en el frontmatter.
 */
export function planTurn(text: string, photoCount: number): TurnPlan {
  const t = text.trim();
  if (photoCount > 0) return { kind: 'photo', effort: 'medium', maxTurns: 14 };
  if (CORRECTION_RE.test(t)) return { kind: 'correction', effort: 'medium', maxTurns: 14 };
  if (COACH_RE.test(t)) return { kind: 'coach', effort: 'medium', maxTurns: 12 };
  // Varias comidas o un plato largo en un mensaje.
  if (t.length > 140 || (t.match(/,| y | luego | despu[eé]s /gi)?.length ?? 0) >= 3) return { kind: 'multi', effort: 'medium', maxTurns: 16 };
  return { kind: 'simple', effort: 'low', maxTurns: 10 };
}

/** Tope de gasto por ejecución. La media real de un turno es ~0,03 $: solo es una red de seguridad. */
export const TURN_BUDGET_USD = 0.25;

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const HISTORY_TURNS = 10;

function contextLines(timezone: string): string[] {
  const now = time.localParts(new Date(), timezone);
  const day = time.nutritionDay(new Date(), timezone);
  const weekday = WEEKDAYS[new Date(`${now.date}T12:00:00Z`).getUTCDay()];
  return [
    `Ahora: ${weekday} ${now.date} ${time.clock(now.minutes)} (${timezone}).`,
    day.date !== now.date ? `Es de madrugada: lo que se coma ahora cuenta para el día ${day.date} (el día nutricional va de 7:00 a 7:00).` : '',
  ];
}

/** El contexto del turno va en el prompt, no en la sesión del SDK: el backend no guarda estado entre turnos. */
export function buildPrompt(input: ChatTurnInput, timezone: string, vision?: string): string {
  const history = input.history.slice(-HISTORY_TURNS).map((m) => {
    const cards = m.artifacts.filter((a) => a.type === 'meal').map((a) => ` [tarjeta de comida meal_id=${a.mealId}]`).join('');
    const photos = m.photoUrls.length ? ' [adjuntó foto]' : '';
    return `${m.role === 'USER' ? 'Usuario' : 'Asistente'}: ${m.text}${photos}${cards}`;
  });
  return [
    '<contexto>',
    ...contextLines(timezone),
    input.photos.length ? `Fotos adjuntas a este mensaje:\n${input.photos.map((p) => `- ${p.absPath}`).join('\n')}` : 'Este mensaje no trae fotos.',
    input.recentPhotos?.length
      ? `Fotos de mensajes anteriores recientes (ábrelas con Read solo si el usuario se refiere a ellas):\n${input.recentPhotos.map((p) => `- ${p.absPath} (hace ${p.minutesAgo} min)`).join('\n')}`
      : '',
    '</contexto>',
    history.length ? `<conversacion_reciente>\n${history.join('\n')}\n</conversacion_reciente>` : '',
    vision
      ? `<analisis_de_fotos>\nfood-vision YA ha analizado las fotos de este mensaje junto con el texto del usuario. Registra a partir de aquí; no vuelvas a delegar en food-vision por estas fotos.\n${vision}\n</analisis_de_fotos>`
      : '',
    `<mensaje_del_usuario>\n${input.text || '(solo foto, sin texto)'}\n</mensaje_del_usuario>`,
  ].filter(Boolean).join('\n\n');
}

/** Lo que recibe food-vision: las fotos y el texto del MISMO mensaje, que las describe o matiza. */
export function buildVisionPrompt(input: ChatTurnInput, timezone: string): string {
  const text = input.text.trim();
  return [
    '<contexto>',
    ...contextLines(timezone),
    `Fotos de este mensaje:\n${input.photos.map((p) => `- ${p.absPath}`).join('\n')}`,
    '</contexto>',
    text
      ? `<texto_del_usuario>\nVa en el mismo mensaje que las fotos: casi siempre las describe o matiza (ingredientes añadidos, cuánto se comió, qué es exactamente). La foto manda en qué hay y cuánto; aplica lo que el texto especifica.\n${text}\n</texto_del_usuario>`
      : 'El usuario no ha escrito nada: solo la foto.',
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
  const readableFiles = [...input.photos, ...(input.recentPhotos ?? [])].map((p) => p.absPath);
  const photoDirs = [...new Set(readableFiles.map((p) => path.dirname(p)))];
  const plan = planTurn(input.text, input.photos.length);
  const agents = await loadAgentDefinitions(config.agents, input.overrides?.effort);
  const traceBody = { name: 'chat-turn', turnId, userId: input.userId, sessionId: time.today(user.timezone), input: input.text, tags: [input.photos.length ? 'foto' : 'texto', plan.kind] };
  // Solo food-research puede usar la web: lo fija su frontmatter; el resto de agentes no lista esas herramientas.
  const builtinTools = ['Read', 'Agent', 'Skill', 'WebSearch', 'WebFetch'];

  return withTrace(traceBody, async (trace) => {
    // 1. Con fotos, food-vision las analiza SIEMPRE antes que nada, con el texto del mismo mensaje como
    //    especificación. En producción el orquestador se saltaba la foto en 7 de 17 mensajes con texto.
    let vision: RunResult | undefined;
    if (input.photos.length) {
      input.onStatus?.('food-vision', 'mirando la foto');
      vision = await runAgent({
        label: 'food-vision', mainAgent: 'food-vision', model: config.agents['food-vision'],
        effort: input.overrides?.effort?.['food-vision'] ?? (agents['food-vision']?.effort as Effort | undefined) ?? 'medium',
        agents, prompt: buildVisionPrompt(input, user.timezone), mcpServers: { nutrition: server },
        builtinTools: ['Read', 'Skill'], allowedTools: ['Read', 'Skill', toolName('search_food')],
        readableDirs: photoDirs, readableFiles: input.photos.map((p) => p.absPath), loadProject: true,
        maxTurns: 16, adaptiveThinking: true, maxBudgetUsd: TURN_BUDGET_USD, trace, onStatus: input.onStatus,
      });
      if (!vision.ok || !vision.text.trim()) hlog.warn({ turnId, error: vision.error }, 'food-vision no devolvió análisis; el orquestador mirará la foto él mismo');
    }
    const visionText = vision?.ok && vision.text.trim() ? vision.text.trim() : undefined;

    // 2. El orquestador, con razonamiento y vueltas según el tipo de turno.
    input.onStatus?.('orchestrator', 'pensando');
    const result = await runAgent({
      label: 'orchestrator', mainAgent: 'orchestrator', model: config.agents.orchestrator, effort: plan.effort,
      agents, prompt: buildPrompt(input, user.timezone, visionText), mcpServers: { nutrition: server },
      builtinTools, allowedTools: [...builtinTools, ...toolNames],
      readableDirs: photoDirs, readableFiles, loadProject: true, maxTurns: plan.maxTurns,
      adaptiveThinking: true, maxBudgetUsd: TURN_BUDGET_USD, trace, onStatus: input.onStatus,
    });

    // Si se cortó por su límite pero ya había escrito una respuesta, se aprovecha.
    const usable = result.ok || /max_(turns|budget)/.test(result.error ?? '');
    const text = usable && result.text.trim() ? result.text : 'No he podido completar la respuesta. Inténtalo de nuevo en un momento.';
    const allStats = [...result.stats, ...(vision?.stats ?? [])];
    trace.end({ output: text, metadata: { turnId, plan, costUsd: result.totalCostUsd + (vision?.totalCostUsd ?? 0), error: result.error } });
    const recorded = await recordRuns(turnId, allStats, trace.traceId, input.userId);
    if (!result.ok) hlog.error({ turnId, userId: input.userId, plan: plan.kind, error: result.error, agents: result.stats.map((s) => `${s.agent}:${s.status}`) }, 'turno sin respuesta válida del orquestador');
    for (const s of allStats) {
      const failed = s.toolCalls.filter((t) => !t.ok).map((t) => t.name.replace('mcp__nutrition__', ''));
      if (s.status === 'ERROR' || failed.length) hlog.warn({ turnId, agent: s.agent, status: s.status, error: s.error, failedTools: failed }, 'agente con fallos en el turno');
    }

    // Trabajo posterior: no bloquea la respuesta al usuario.
    void (async () => {
      if (input.overrides?.judges !== false) await judgeRuns(recorded, { turnId, userId: input.userId, trace, config, photos: input.photos.map((p) => p.absPath), photoDirs });
      await maybeRunLearningPass(input.userId);
      await flushTraces();
    })().catch((e) => hlog.error({ turnId, err: errMsg(e) }, 'fallo en el trabajo posterior al turno (jueces, aprendizaje o trazas)'));

    return {
      turnId, text, artifacts: ctx.artifacts, ok: usable && Boolean(result.text.trim()),
      agents: allStats.map((s) => ({ agent: s.agent, model: s.model })),
    };
  });
}
