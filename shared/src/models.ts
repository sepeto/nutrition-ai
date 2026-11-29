import { z } from 'zod';

/** Agentes del harness. El nombre coincide con el fichero de harness/workspace/.claude/agents/<nombre>.md */
export const AGENTS = ['orchestrator', 'food-vision', 'nutrition-coach', 'learning-memory'] as const;
export type AgentName = (typeof AGENTS)[number];

/** Agentes cuya salida puntúan los jueces. */
export const JUDGED_AGENTS = ['orchestrator', 'food-vision', 'nutrition-coach', 'learning-memory'] as const;
export type JudgedAgent = (typeof JUDGED_AGENTS)[number];

export const AGENT_LABEL: Record<string, string> = {
  orchestrator: 'Orquestador',
  'food-vision': 'Food Vision',
  'nutrition-coach': 'Coach',
  'learning-memory': 'Memoria',
  judge: 'Juez',
  'meta-judge': 'Meta-juez',
  recovered: 'Pruebas de desarrollo (recuperado)',
};

/**
 * Modelos seleccionables en el panel. Precios en USD por millón de tokens (API de Anthropic, nov. 2026).
 * Se usan para repartir el coste por agente; el coste total del turno lo da el propio SDK.
 * cacheRead de Haiku y los cacheWrite son estimaciones (10 % y 125 % del precio de entrada).
 */
export const MODELS = [
  { id: 'claude-fable-5-2', label: 'Fable 5.2', input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 },
  { id: 'claude-opus-5-5', label: 'Opus 5.5', input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
] as const;
export type ModelId = (typeof MODELS)[number]['id'];
const MODEL_IDS = MODELS.map((m) => m.id) as [ModelId, ...ModelId[]];
export const modelLabel = (id: string) => MODELS.find((m) => m.id === id)?.label ?? id;

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export function estimateCostUsd(model: string, u: TokenUsage): number {
  // La API puede devolver el id con fecha (`claude-haiku-5-5-2026…`): también cuenta.
  const m = MODELS.find((x) => model === x.id || model.startsWith(`${x.id}-`));
  if (!m) return 0;
  return (u.inputTokens * m.input + u.outputTokens * m.output + u.cacheReadTokens * m.cacheRead + u.cacheWriteTokens * m.cacheWrite) / 1e6;
}

const modelId = z.enum(MODEL_IDS);

/** Configuración editable desde la pestaña «Modelos». Se guarda en AppSetting('modelConfig'). */
export const ModelConfigSchema = z.object({
  agents: z.object({
    orchestrator: modelId,
    'food-vision': modelId,
    'nutrition-coach': modelId,
    'learning-memory': modelId,
  }),
  judges: z.object({
    enabled: z.boolean(),
    models: z.object({ orchestrator: modelId, 'food-vision': modelId, 'nutrition-coach': modelId, 'learning-memory': modelId }),
    /** Fracción de respuestas que se evalúan (1 = todas). */
    sampleRate: z.number().min(0).max(1),
    /** Juez de jueces. Fable por defecto: máxima precisión. */
    metaModel: modelId,
    metaSampleRate: z.number().min(0).max(1),
  }),
});
export type ModelConfig = z.infer<typeof ModelConfigSchema>;

export const DEFAULT_MODEL_CONFIG: ModelConfig = {
  agents: {
    orchestrator: 'claude-sonnet-5-5',
    'food-vision': 'claude-opus-5-5',
    'nutrition-coach': 'claude-haiku-5-5',
    'learning-memory': 'claude-haiku-5-5',
  },
  judges: {
    enabled: true,
    models: { orchestrator: 'claude-sonnet-5-5', 'food-vision': 'claude-opus-5-5', 'nutrition-coach': 'claude-sonnet-5-5', 'learning-memory': 'claude-sonnet-5-5' },
    sampleRate: 0.3,
    metaModel: 'claude-fable-5-2',
    metaSampleRate: 0.5,
  },
};
