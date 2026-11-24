// Piezas puras de voz y configuración: volumen del audio (para diagnosticar notas mudas) y la actualización de
// configuraciones guardadas antes de añadir el juez del orquestador (no debe tirar los modelos elegidos).
import { describe, expect, it } from 'vitest';
import { ModelConfigSchema } from '@nutrition/shared';
import { upgradeModelConfig } from '../src/settings';
import { audioLevel, isSupportedAudio } from '../src/speech';

describe('voz', () => {
  it('mide el volumen: silencio frente a señal', () => {
    expect(audioLevel(new Float32Array(16000)).peakDb).toBe(-120);
    const tone = Float32Array.from({ length: 16000 }, (_, i) => 0.5 * Math.sin(i / 5));
    const { peakDb, rmsDb } = audioLevel(tone);
    expect(peakDb).toBeCloseTo(-6, 0);
    expect(rmsDb).toBeLessThan(peakDb);
  });
  it('acepta los formatos de móvil con sus parámetros', () => {
    expect(isSupportedAudio('audio/webm;codecs=opus')).toBe(true);
    expect(isSupportedAudio('audio/mp4')).toBe(true);
    expect(isSupportedAudio('image/png')).toBe(false);
  });
});

describe('configuración de modelos', () => {
  it('una configuración guardada sin juez del orquestador conserva sus modelos', () => {
    const old = {
      agents: { orchestrator: 'claude-haiku-5-5', 'food-vision': 'claude-haiku-5-5', 'nutrition-coach': 'claude-haiku-5-5', 'learning-memory': 'claude-haiku-5-5' },
      judges: { enabled: true, models: { 'food-vision': 'claude-haiku-5-5', 'nutrition-coach': 'claude-haiku-5-5', 'learning-memory': 'claude-haiku-5-5' }, sampleRate: 1, metaModel: 'claude-sonnet-5-5', metaSampleRate: 0.5 },
    };
    expect(ModelConfigSchema.safeParse(old).success).toBe(false); // sin actualizar, se perdería
    const parsed = ModelConfigSchema.parse(upgradeModelConfig(old));
    expect(parsed.agents.orchestrator).toBe('claude-haiku-5-5');
    expect(parsed.judges.models.orchestrator).toBe('claude-haiku-5-5');
    expect(parsed.judges.metaModel).toBe('claude-sonnet-5-5');
  });
});
