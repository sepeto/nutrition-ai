// Configuración editable desde el panel «Modelos». Se guarda como JSON validado en AppSetting.
import { prisma } from '@nutrition/database';
import { DEFAULT_MODEL_CONFIG, ModelConfigSchema, type ModelConfig } from '@nutrition/shared';
import { emitChange } from './events';

const KEY = 'modelConfig';

export async function getModelConfig(): Promise<ModelConfig> {
  const row = await prisma.appSetting.findUnique({ where: { key: KEY } });
  const parsed = ModelConfigSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : DEFAULT_MODEL_CONFIG; // config ausente o de una versión vieja → valores por defecto
}

export async function setModelConfig(raw: unknown): Promise<ModelConfig> {
  const value = ModelConfigSchema.parse(raw);
  await prisma.appSetting.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
  emitChange('settings');
  return value;
}
