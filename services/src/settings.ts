// Configuración editable desde el panel «Modelos». Se guarda como JSON validado en AppSetting.
import { prisma } from '@nutrition/database';
import { DEFAULT_MODEL_CONFIG, ModelConfigSchema, type ModelConfig } from '@nutrition/shared';
import { emitChange } from './events';

const KEY = 'modelConfig';

/**
 * Completa configuraciones guardadas con una versión anterior en vez de tirarlas: si no, añadir un campo devolvería
 * los modelos por defecto y cambiaría en silencio los que eligió el usuario. Hoy: el juez del orquestador (24-11-2026)
 * usa el mismo modelo que el juez del coach.
 */
export function upgradeModelConfig(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  const v = structuredClone(value) as { judges?: { models?: Record<string, string> } };
  const models = v.judges?.models;
  if (models && !models.orchestrator) models.orchestrator = models['nutrition-coach'] ?? DEFAULT_MODEL_CONFIG.judges.models.orchestrator;
  return v;
}

export async function getModelConfig(): Promise<ModelConfig> {
  const row = await prisma.appSetting.findUnique({ where: { key: KEY } });
  if (!row) return DEFAULT_MODEL_CONFIG;
  const parsed = ModelConfigSchema.safeParse(upgradeModelConfig(row.value));
  if (parsed.success) return parsed.data;
  // Antes esto pasaba sin decir nada y los agentes cambiaban de modelo sin que nadie lo supiera.
  console.warn(JSON.stringify({ level: 40, time: Date.now(), src: 'services', msg: 'configuración de modelos guardada no válida: se usan los valores por defecto', issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) }));
  return DEFAULT_MODEL_CONFIG;
}

export async function setModelConfig(raw: unknown): Promise<ModelConfig> {
  const value = ModelConfigSchema.parse(raw);
  await prisma.appSetting.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
  emitChange('settings');
  return value;
}
