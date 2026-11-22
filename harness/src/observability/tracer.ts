// Trazas en Langfuse (SDK v4+, sobre OpenTelemetry). Si no hay claves, todo es un no-op: el harness
// nunca depende de Langfuse para funcionar.
//
// Forma de una traza (un turno de chat):
//   chat-turn                              ← raíz del turno (entrada del usuario → respuesta)
//   └─ agent  orchestrator                 ← un nodo "agent" por agente
//      ├─ generation  llm                  ← cada respuesta del modelo (modelo, tokens)
//      ├─ tool  log_meal                   ← cada herramienta (entrada, salida, duración)
//      └─ agent  food-vision               ← subagente, anidado bajo quien lo invocó
//         ├─ generation  llm
//         └─ tool  search_food
//      evaluator  judge / meta-judge       ← jueces, añadidos después de responder
//   scores:  judge:food-vision = 8.5 · meta-judge:food-vision = 1
import { LangfuseClient } from '@langfuse/client';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import { propagateAttributes, startObservation } from '@langfuse/tracing';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { recordTurnSteps } from './steps';

export type NodeKind = 'span' | 'agent' | 'tool' | 'evaluator';

/** Nodo de traza mínimo que usa el harness. Lo cumplen los nodos reales y el no-op. */
export interface TraceNode {
  /** Id de la traza en Langfuse; undefined si las trazas están desactivadas. */
  traceId?: string;
  span(body: { name: string; kind?: NodeKind; input?: unknown; metadata?: Record<string, unknown> }): TraceNode;
  /** `usage` y `cost` van con las claves de Langfuse; el coste lo calculamos nosotros porque Langfuse
   *  no conoce los precios de los modelos Claude 5 y, sin él, todas sus gráficas de coste salen a cero. */
  generation(body: { name: string; model?: string; output?: unknown; usage?: Record<string, number>; cost?: Record<string, number>; /** Cuándo empezó a pensar el modelo (ms). */ startedAt?: number }): TraceNode;
  update(body: Record<string, unknown>): void;
  /** Cierra el nodo, opcionalmente fijando antes salida, nivel, etc. `endAt` (ms) fija la hora de fin si no es ahora. */
  end(body?: Record<string, unknown> & { endAt?: number }): void;
}

const NOOP: TraceNode = { span: () => NOOP, generation: () => NOOP, update: () => undefined, end: () => undefined };

interface Backend {
  processor: LangfuseSpanProcessor;
  client: LangfuseClient;
}
let backend: Backend | null | undefined;

function getBackend(): Backend | null {
  if (backend !== undefined) return backend;
  const { LANGFUSE_PUBLIC_KEY: publicKey, LANGFUSE_SECRET_KEY: secretKey, LANGFUSE_BASE_URL: baseUrl } = process.env;
  if (!publicKey || !secretKey) return (backend = null);
  const processor = new LangfuseSpanProcessor({ publicKey, secretKey, baseUrl });
  new NodeTracerProvider({ spanProcessors: [processor] }).register(); // registra también el contexto asíncrono
  return (backend = { processor, client: new LangfuseClient({ publicKey, secretKey, baseUrl }) });
}

export const tracingEnabled = () => getBackend() !== null;

/** URL base de las trazas en la interfaz de Langfuse, o null si está desactivado. */
export function traceBaseUrl(): string | null {
  if (!tracingEnabled()) return null;
  const base = process.env.LANGFUSE_BASE_URL ?? 'https://cloud.langfuse.com';
  return `${base}/project/${process.env.LANGFUSE_PROJECT_ID ?? 'nutrition-ai'}/traces`;
}

// La API de Langfuse tipa cada clase de observación por separado; aquí basta con su forma común.
interface Observation {
  traceId: string;
  startObservation(name: string, attributes: object, options: object): Observation;
  update(attributes: object): unknown;
  end(endTime?: Date): void;
}

function wrap(obs: Observation): TraceNode {
  return {
    traceId: obs.traceId,
    span: ({ name, kind = 'span', ...attrs }) => wrap(obs.startObservation(name, attrs, { asType: kind })),
    generation: ({ name, usage, cost, startedAt, ...attrs }) =>
      wrap(obs.startObservation(name, { ...attrs, usageDetails: usage, costDetails: cost }, { asType: 'generation', ...(startedAt ? { startTime: new Date(startedAt) } : {}) })),
    update: (body) => void obs.update(body),
    end: (body) => {
      const { endAt, ...rest } = body ?? {};
      if (body) obs.update(rest);
      obs.end(endAt ? new Date(endAt) : undefined);
    },
  };
}

/**
 * Ejecuta `fn` dentro de una traza nueva. Usuario, sesión y etiquetas se propagan a todos los nodos
 * creados dentro, incluidos los que se añaden después en segundo plano (jueces).
 * Quien recibe el nodo raíz es responsable de cerrarlo con `end({ output })`.
 */
export function withTrace<T>(
  body: { name: string; userId?: string; sessionId?: string; input?: unknown; tags?: string[]; /** Si se da, cada paso se guarda también para el mapa del turno. */ turnId?: string },
  fn: (root: TraceNode) => Promise<T>,
): Promise<T> {
  const local = (root: TraceNode) => (body.turnId ? recordTurnSteps(body.turnId, body.name, root, body.input) : root);
  if (!getBackend()) return fn(local(NOOP));
  return propagateAttributes({ traceName: body.name, userId: body.userId, sessionId: body.sessionId, tags: body.tags }, () =>
    fn(local(wrap(startObservation(body.name, { input: body.input }) as unknown as Observation))),
  );
}

/** Nota de un juez (0-10) o acuerdo del meta-juez (0/1) sobre una traza. */
export function score(traceId: string, name: string, value: number, comment?: string): void {
  getBackend()?.client.score.create({ traceId, name, value, comment });
}

export async function flushTraces(): Promise<void> {
  const b = getBackend();
  if (!b) return;
  await Promise.all([b.processor.forceFlush(), b.client.flush()]).catch(() => undefined); // Langfuse caído no debe tumbar nada
}
