// Envoltorio ÚNICO sobre `query()` del Claude Agent SDK. Todo lo que habla con Claude pasa por aquí:
// orquestador, pasada de aprendizaje y jueces. Hace cuatro cosas:
//   1. Configura el SDK (proyecto, agentes, herramientas, permisos, hooks).
//   2. Recorre el flujo de mensajes y lo convierte en eventos de estado para la interfaz.
//   3. Lleva la cuenta por agente (modelo, tokens, coste, latencia, herramientas).
//   4. Vuelca la misma estructura a una traza de Langfuse.
import { hlog } from '../log';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { query, type AgentDefinition, type HookCallback, type Options } from '@anthropic-ai/claude-agent-sdk';
import { estimateCostUsd, type TokenUsage } from '@nutrition/shared';
import { WORKSPACE_DIR } from '../config';
import type { TraceNode } from '../observability/tracer';

export interface AgentStats {
  agent: string;
  model: string;
  usage: TokenUsage;
  costUsd: number;
  latencyMs: number;
  toolCalls: { name: string; ms: number; ok: boolean }[];
  input: string;
  output: string;
  status: 'OK' | 'ERROR';
  error?: string;
}

export interface RunOptions {
  /** Nombre con el que se contabiliza el hilo principal: orchestrator, learning-memory, judge… */
  label: string;
  model: string;
  prompt: string;
  /** Agente de `agents` que actúa como hilo principal (equivale a `claude --agent`). */
  mainAgent?: string;
  agents?: Record<string, AgentDefinition>;
  /** Prompt de sistema cuando no hay mainAgent (jueces). */
  systemPrompt?: string;
  mcpServers?: Options['mcpServers'];
  /** Herramientas integradas de Claude Code disponibles. Por defecto ninguna. */
  builtinTools?: string[];
  /** Herramientas preaprobadas (integradas y mcp__servidor__herramienta). El resto se deniega. */
  allowedTools?: string[];
  /** Únicas carpetas que `Read` puede abrir (lo impone un hook PreToolUse). */
  readableDirs?: string[];
  /** Si se da, `Read` solo puede abrir exactamente estos ficheros (las fotos del turno). */
  readableFiles?: string[];
  /** Cargar CLAUDE.md, reglas, skills del workspace. Los jueces van aislados (false). */
  loadProject?: boolean;
  /** JSON Schema de la salida estructurada. */
  outputSchema?: Record<string, unknown>;
  maxTurns?: number;
  /** Esfuerzo de razonamiento del hilo principal. Bajo para enrutar; el del modelo por defecto si se omite. */
  effort?: 'low' | 'medium' | 'high';
  /** Razonamiento adaptativo: el modelo decide cuánto pensar en cada llamada, con el `effort` como techo. */
  adaptiveThinking?: boolean;
  /** Tope de gasto de la ejecución entera (subagentes incluidos). Red de seguridad, no un objetivo. */
  maxBudgetUsd?: number;
  trace: TraceNode;
  onStatus?: (agent: string, text: string) => void;
}

export interface RunResult {
  ok: boolean;
  text: string;
  structured?: unknown;
  /** stats[0] es el hilo principal; el resto, subagentes en orden de invocación. */
  stats: AgentStats[];
  totalCostUsd: number;
  error?: string;
}

export const TOOL_STATUS: Record<string, string> = {
  Read: 'mirando la foto',
  WebSearch: 'buscando el alimento en internet',
  WebFetch: 'leyendo una tabla nutricional',
  save_researched_food: 'guardando el alimento investigado',
  Skill: 'consultando un procedimiento',
  search_food: 'buscando en el catálogo',
  save_food: 'actualizando el catálogo',
  merge_foods: 'fusionando alimentos duplicados',
  list_added_foods: 'revisando el catálogo',
  log_meal: 'registrando la comida',
  suggest_replies: 'preparando la respuesta',
  update_item_grams: 'corrigiendo cantidades',
  replace_item: 'cambiando un ingrediente',
  add_item: 'añadiendo un ingrediente',
  remove_item: 'quitando un ingrediente',
  delete_meal: 'eliminando la comida',
  search_exercise: 'buscando el ejercicio',
  log_workout: 'registrando el ejercicio',
  update_workout_entry: 'corrigiendo el ejercicio',
  delete_workout: 'eliminando la sesión',
  get_routine: 'leyendo tu rutina',
  set_routine: 'guardando tu rutina',
  get_training_week: 'revisando tu entrenamiento',
  log_supplement: 'anotando el suplemento',
  log_sleep: 'anotando el sueño',
  get_day: 'consultando tu día',
  get_history: 'revisando tu histórico',
  get_profile: 'leyendo tu perfil',
  update_profile: 'guardando tu ficha',
  apply_suggested_goal: 'aplicando el objetivo calculado',
  log_weight: 'anotando el peso',
  set_goal: 'actualizando el objetivo',
  get_pending_corrections: 'estudiando tus correcciones',
  list_learnings: 'repasando lo aprendido',
  propose_learning: 'proponiendo una regla',
};

const SUBAGENT_TOOLS = new Set(['Agent', 'Task']);
const shortTool = (name: string) => name.replace(/^mcp__[^_]+__/, '');
const emptyUsage = (): TokenUsage => ({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 });
const newStats = (agent: string, model: string, input: string): AgentStats => ({
  agent, model, usage: emptyUsage(), costUsd: 0, latencyMs: 0, toolCalls: [], input, output: '', status: 'OK',
});

type ApiUsage = { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null } | undefined;

/** Tokens y coste de una respuesta del modelo, con las claves que entiende Langfuse. Incluye la caché,
 *  que es la mayor parte de la entrada: sin ella Langfuse vería "2 tokens de entrada" por llamada. */
const toUsage = (u: ApiUsage): TokenUsage => ({
  inputTokens: u?.input_tokens ?? 0, outputTokens: u?.output_tokens ?? 0,
  cacheReadTokens: u?.cache_read_input_tokens ?? 0, cacheWriteTokens: u?.cache_creation_input_tokens ?? 0,
});
/** Uso de una llamada: el del arranque (entrada y caché) completado con el del `message_delta` (salida real). */
const mergeUsage = (start: ApiUsage, final: ApiUsage): ApiUsage =>
  ({ ...start, ...Object.fromEntries(Object.entries(final ?? {}).filter(([, v]) => v !== null && v !== undefined)) });

function generationUsage(model: string, u: ApiUsage) {
  const t = toUsage(u);
  const usage = { input: t.inputTokens, output: t.outputTokens, cache_read_input_tokens: t.cacheReadTokens, cache_creation_input_tokens: t.cacheWriteTokens };
  const part = (n: keyof TokenUsage) => estimateCostUsd(model, { ...emptyUsage(), [n]: t[n] });
  const cost = { input: part('inputTokens'), output: part('outputTokens'), cache_read_input_tokens: part('cacheReadTokens'), cache_creation_input_tokens: part('cacheWriteTokens'), total: estimateCostUsd(model, t) };
  return { usage, cost };
}

function blockText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((b) => (b && typeof b === 'object' && 'text' in b ? String((b as { text: unknown }).text) : '')).join('');
}

/**
 * Hook PreToolUse: `Read` solo sobre las fotos de este turno. Es la barrera entre el agente y el disco.
 * Con `files` se permiten exactamente esos ficheros (la carpeta del mes la comparten todos los usuarios);
 * sin ellos, cualquier fichero dentro de `dirs`.
 */
function readGuard(dirs: string[], files?: string[]): HookCallback {
  const roots = dirs.map((d) => path.resolve(d).toLowerCase() + path.sep);
  const exact = files ? new Set(files.map((f) => path.resolve(f).toLowerCase())) : null;
  return async (input) => {
    if (input.hook_event_name !== 'PreToolUse') return {};
    const file = (input.tool_input as { file_path?: string } | undefined)?.file_path;
    const target = file ? path.resolve(file).toLowerCase() : '';
    if (exact ? exact.has(target) : roots.some((r) => target.startsWith(r))) return {};
    return {
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'Solo puedes leer las fotos adjuntas a este turno.' },
    };
  };
}

let skillNames: string[] | undefined;
/** Nombres de las skills de `workspace/.claude/skills/` (una carpeta por skill). */
function workspaceSkills(): string[] {
  skillNames ??= readdirSync(path.join(WORKSPACE_DIR, '.claude', 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  return skillNames;
}

export function buildOptions(o: RunOptions): Options {
  // Sin tareas en segundo plano: el orquestador espera a su subagente en vez de lanzarlo y seguir hablando.
  // Así el turno es una secuencia clara (y medible) y no gasta una llamada extra en "se lo he pasado al coach".
  const env: Record<string, string | undefined> = { ...process.env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1',
    // Sin las skills que trae Claude Code (dataviz, code-review…): los subagentes las veían en su lista.
    CLAUDE_CODE_DISABLE_BUNDLED_SKILLS: '1' };
  delete env.CLAUDECODE; // por si el backend se lanza desde una sesión de Claude Code
  delete env.CLAUDE_CODE_ENTRYPOINT;
  return {
    cwd: WORKSPACE_DIR,
    model: o.model,
    ...(o.mainAgent ? { agent: o.mainAgent } : {}),
    ...(o.agents ? { agents: o.agents } : {}),
    ...(o.systemPrompt ? { systemPrompt: o.systemPrompt } : {}),
    // Solo 'project': nunca la configuración personal (~/.claude) de quien ejecute el backend.
    settingSources: o.loadProject ? ['project'] : [],
    // Solo las skills del workspace: con 'all' también entraban las que trae Claude Code y las de carpetas superiores.
    ...(o.loadProject ? { skills: workspaceSkills() } : {}),
    tools: o.builtinTools ?? [],
    allowedTools: o.allowedTools ?? [],
    mcpServers: o.mcpServers ?? {},
    strictMcpConfig: true,
    permissionMode: 'dontAsk',
    maxTurns: o.maxTurns ?? 20,
    // Solo para leer el `message_delta` final de cada llamada: es el único sitio con los tokens de salida
    // reales (los mensajes completos traen los del arranque, casi siempre 1-5).
    includePartialMessages: true,
    ...(o.effort ? { effort: o.effort } : {}),
    ...(o.adaptiveThinking ? { thinking: { type: 'adaptive' as const, display: 'omitted' as const } } : {}),
    ...(o.maxBudgetUsd ? { maxBudgetUsd: o.maxBudgetUsd } : {}),
    additionalDirectories: o.readableDirs ?? [],
    hooks: { PreToolUse: [{ matcher: 'Read', hooks: [readGuard(o.readableDirs ?? [], o.readableFiles)] }] },
    ...(o.outputSchema ? { outputFormat: { type: 'json_schema' as const, schema: o.outputSchema } } : {}),
    persistSession: false,
    // Con título fijo el SDK no hace una llamada extra al modelo para inventar el nombre de la sesión.
    title: `nutrition-${o.label}`,
    env,
  };
}

/**
 * El flujo no da tokens fiables por mensaje (llegan parciales), pero el resultado final sí da el
 * consumo exacto POR MODELO. Se reparte entre los agentes que usaron cada modelo, a partes
 * proporcionales a su actividad observada. Si dos agentes comparten modelo, el reparto es aproximado.
 */
function settleUsage(stats: AgentStats[], modelUsage: Record<string, { inputTokens: number; outputTokens: number; cacheReadInputTokens: number; cacheCreationInputTokens: number; costUSD: number }>, weights: Map<AgentStats, number>): void {
  // El SDK puede emitir más de un `result` en la misma ejecución, cada uno con el consumo ACUMULADO.
  // Se parte siempre de cero para no sumar dos veces lo mismo.
  for (const s of stats) {
    s.usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
    s.costUsd = 0;
  }
  for (const [model, u] of Object.entries(modelUsage)) {
    let owners = stats.filter((s) => model.startsWith(s.model) || s.model.startsWith(model));
    if (!owners.length) owners = [stats[0]!]; // llamadas auxiliares del propio Claude Code → al hilo principal
    const total = owners.reduce((sum, s) => sum + (weights.get(s) ?? 0), 0);
    for (const s of owners) {
      const share = total > 0 ? (weights.get(s) ?? 0) / total : 1 / owners.length;
      s.usage.inputTokens += Math.round(u.inputTokens * share);
      s.usage.outputTokens += Math.round(u.outputTokens * share);
      s.usage.cacheReadTokens += Math.round(u.cacheReadInputTokens * share);
      s.usage.cacheWriteTokens += Math.round(u.cacheCreationInputTokens * share);
      s.costUsd += u.costUSD * share;
    }
  }
  for (const s of stats) if (!s.costUsd) s.costUsd = estimateCostUsd(s.model, s.usage);
}

/**
 * Plan B cuando la ejecución muere sin `result` (error de la API a medias, proceso cortado, crédito agotado):
 * las llamadas ya hechas se han cobrado igual. Se suma lo visto llamada a llamada, a precio de lista.
 * Es un mínimo (el SDK no enseña la última llamada de un subagente), pero antes se apuntaba 0 $.
 */
export function settleFromCalls(calls: Iterable<{ owner: AgentStats; model: string; usage: ApiUsage }>): number {
  let total = 0;
  for (const c of calls) {
    const t = toUsage(c.usage);
    for (const k of Object.keys(t) as (keyof TokenUsage)[]) c.owner.usage[k] += t[k];
    const cost = estimateCostUsd(c.model, t);
    c.owner.costUsd += cost;
    total += cost;
  }
  return total;
}

export async function runAgent(o: RunOptions): Promise<RunResult> {
  const started = Date.now();
  const main = newStats(o.label, o.model, o.prompt);
  const stats: AgentStats[] = [main];
  const mainSpan = o.trace.span({ name: o.label, kind: o.label.includes('judge') ? 'evaluator' : 'agent', input: o.prompt, metadata: { model: o.model } });

  // Estado del flujo: qué subagente o herramienta corresponde a cada tool_use_id.
  type Sub = { stats: AgentStats; span: TraceNode; at: number; caller: AgentStats; closed?: boolean };
  const subagents = new Map<string, Sub>();
  const closeSub = (sub: Sub, out: string, failed: boolean) => {
    sub.closed = true;
    sub.stats.latencyMs = Date.now() - sub.at;
    sub.stats.output = out;
    if (failed) Object.assign(sub.stats, { status: 'ERROR', error: out.slice(0, 500) });
    sub.span.end({ output: out, level: failed ? 'ERROR' : 'DEFAULT' });
    lastAt.set(sub.caller, Date.now());
  };
  const tools = new Map<string, { name: string; owner: AgentStats; span: TraceNode; at: number }>();
  const generations = new Map<string, TraceNode>();
  // Tiempos reales de cada llamada al modelo: empieza cuando su agente recibe lo último (inicio o resultado de
  // herramienta) y acaba cuando llega la respuesta. Sin esto todas durarían hasta el final del agente.
  const lastAt = new Map<AgentStats, number>([[main, started]]);
  const genEnd = new Map<string, number>();
  const genOut = new Map<string, string[]>();
  // Uso por llamada: el del arranque (entrada y caché) se completa con el del `message_delta` (salida real).
  const genUsage = new Map<string, { owner: AgentStats; model: string; usage: ApiUsage }>();
  const streaming = new Map<string, string>(); // hilo (parent_tool_use_id o 'main') → id de la llamada en curso
  const finalUsage = new Map<string, ApiUsage>();
  const settleGeneration = (id: string) => {
    const g = generations.get(id);
    const u = genUsage.get(id);
    const f = finalUsage.get(id);
    if (!g || !u || !f) return;
    const { usage, cost } = generationUsage(u.model, mergeUsage(u.usage, f));
    g.update({ usageDetails: usage, costDetails: cost });
  };
  const weights = new Map<AgentStats, number>();
  const ownerOf = (parentId: string | null) => (parentId ? subagents.get(parentId) : undefined);

  let text = '';
  let structured: unknown;
  let error: string | undefined;
  let totalCostUsd = 0;
  let settled = false; // ha llegado un `result` con el consumo exacto

  try {
    for await (const msg of query({ prompt: o.prompt, options: buildOptions(o) })) {
      if (msg.type === 'assistant') {
        const sub = ownerOf(msg.parent_tool_use_id);
        const owner = sub?.stats ?? main;
        const span = sub?.span ?? mainSpan;
        const m = msg.message;
        if (sub && m.model) owner.model = m.model;
        weights.set(owner, (weights.get(owner) ?? 0) + 1 + (m.usage?.output_tokens ?? 0));

        for (const block of m.content) {
          if (block.type === 'text' && !sub) text = block.text; // el último texto del hilo principal es la respuesta
          if (block.type !== 'tool_use') continue;
          const input = block.input as Record<string, unknown>;
          if (SUBAGENT_TOOLS.has(block.name)) {
            const name = String(input.subagent_type ?? 'subagent');
            const s = newStats(name, o.agents?.[name]?.model ?? o.model, String(input.prompt ?? ''));
            stats.push(s);
            subagents.set(block.id, { stats: s, caller: owner, span: span.span({ name, kind: 'agent', input: input.prompt, metadata: { model: s.model } }), at: Date.now() });
            lastAt.set(s, Date.now());
            o.onStatus?.(name, 'trabajando');
          } else {
            const name = shortTool(block.name);
            tools.set(block.id, { name, owner, span: span.span({ name, kind: 'tool', input }), at: Date.now() });
            o.onStatus?.(owner.agent, TOOL_STATUS[name] ?? name);
          }
        }
        // Una generación por respuesta del modelo (varios bloques comparten message.id).
        const out = m.content.map((b) => (b.type === 'text' ? b.text : b.type === 'tool_use' ? `→ ${SUBAGENT_TOOLS.has(b.name) ? String((b.input as { subagent_type?: string }).subagent_type ?? 'subagente') : shortTool(b.name)}` : '')).filter(Boolean).join('\n');
        // El SDK entrega cada bloque de una misma respuesta como mensaje aparte: se acumulan en la misma llamada.
        const gen = generations.get(m.id);
        const parts = [...(genOut.get(m.id) ?? []), out].filter(Boolean);
        genOut.set(m.id, parts);
        const { usage, cost } = generationUsage(m.model, m.usage);
        if (gen) gen.update({ output: parts.join('\n') });
        else {
          generations.set(m.id, span.generation({ name: 'llm', model: m.model, output: out, usage, cost, startedAt: lastAt.get(owner) ?? started }));
          genUsage.set(m.id, { owner, model: m.model, usage: m.usage });
          settleGeneration(m.id);
        }
        // Fin = llega el primer bloque; los siguientes pueden llegar tras ejecutarse herramientas anteriores.
        if (!genEnd.has(m.id)) genEnd.set(m.id, Date.now());
        lastAt.set(owner, Date.now());
      } else if (msg.type === 'user') {
        const content = msg.message.content;
        if (!Array.isArray(content)) continue;
        for (const block of content) {
          if (block.type !== 'tool_result') continue;
          const out = blockText(block.content);
          const sub = subagents.get(block.tool_use_id);
          const tool = tools.get(block.tool_use_id);
          if (sub) {
            // Si aun así el SDK lo lanzó en segundo plano, este resultado es solo el aviso de arranque:
            // el subagente se cierra cuando llegue su `task_notification`.
            if (/^Async agent launched/i.test(out)) continue;
            closeSub(sub, out, Boolean(block.is_error));
          } else if (tool) {
            tool.owner.toolCalls.push({ name: tool.name, ms: Date.now() - tool.at, ok: !block.is_error });
            tool.span.end({ output: out.slice(0, 4000), level: block.is_error ? 'ERROR' : 'DEFAULT' });
            lastAt.set(tool.owner, Date.now());
          }
        }
      } else if (msg.type === 'stream_event') {
        const thread = msg.parent_tool_use_id ?? 'main';
        const ev = msg.event;
        if (ev.type === 'message_start') streaming.set(thread, ev.message.id);
        else if (ev.type === 'message_delta') {
          const id = streaming.get(thread);
          if (id) {
            finalUsage.set(id, ev.usage as ApiUsage);
            settleGeneration(id);
          }
        }
      } else if (msg.type === 'system' && msg.subtype === 'task_notification' && msg.tool_use_id) {
        const sub = subagents.get(msg.tool_use_id);
        if (sub && !sub.closed) closeSub(sub, msg.summary, msg.status !== 'completed');
      } else if (msg.type === 'result') {
        totalCostUsd = msg.total_cost_usd ?? 0;
        settled = true;
        if (process.env.DEBUG_USAGE) console.error('[uso]', o.label, JSON.stringify({ total: msg.total_cost_usd, modelUsage: msg.modelUsage }));
        settleUsage(stats, msg.modelUsage ?? {}, weights);
        // Comprobación de cuadre: lo repartido entre agentes debe sumar el total que da el SDK.
        const assigned = stats.reduce((sum, s) => sum + s.costUsd, 0);
        if (totalCostUsd > 0 && Math.abs(assigned - totalCostUsd) > 0.01 * totalCostUsd) {
          hlog.warn({ agent: o.label, assigned, totalCostUsd }, 'coste repartido entre agentes no cuadra con el del SDK; se ajusta al total');
          // Sin nada repartido (el SDK dio total pero no desglose) va entero al hilo principal: dividir por 0 daba NaN.
          if (assigned > 0) for (const s of stats) s.costUsd *= totalCostUsd / assigned;
          else main.costUsd = totalCostUsd;
        }
        if (msg.subtype === 'success') {
          text = msg.result || text;
          structured = msg.structured_output;
        } else {
          error = `El agente terminó con ${msg.subtype}`;
          // Al tocar el tope de vueltas o de gasto, se aprovecha lo último que escribió si es una respuesta.
          if ((msg.subtype === 'error_max_turns' || msg.subtype === 'error_max_budget_usd') && text.trim()) {
            hlog.warn({ agent: o.label, subtype: msg.subtype }, 'agente cortado por su límite; se usa su último texto');
          }
        }
      }
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  if (!settled && genUsage.size) {
    totalCostUsd = settleFromCalls([...genUsage].map(([id, u]) => ({ ...u, usage: mergeUsage(u.usage, finalUsage.get(id)) })));
    hlog.warn({ agent: o.label, calls: genUsage.size, totalCostUsd, error }, 'ejecución sin resultado final del SDK; el gasto se apunta sumando sus llamadas');
  }
  for (const s of subagents.values()) if (!s.closed) closeSub(s, s.stats.output || '(el subagente no avisó de su final)', false);
  for (const [id, g] of generations) g.end({ endAt: genEnd.get(id) });
  main.latencyMs = Date.now() - started;
  main.output = text;
  if (error) Object.assign(main, { status: 'ERROR', error });
  // Los jueces responden con salida estructurada y sin texto: se guarda esa salida para poder leerla en la traza.
  mainSpan.end({ output: text || (structured === undefined ? '' : structured), level: error ? 'ERROR' : 'DEFAULT', statusMessage: error });
  return { ok: !error, text, structured, stats, totalCostUsd, error };
}
