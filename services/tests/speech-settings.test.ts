// Piezas puras de voz y configuración: volumen del audio (para diagnosticar notas mudas) y la actualización de
// configuraciones guardadas antes de añadir el juez del orquestador (no debe tirar los modelos elegidos).
import { describe, expect, it } from 'vitest';
import { ModelConfigSchema } from '@nutrition/shared';
import { upgradeModelConfig } from '../src/settings';
import { audioLevel, bandDropDb, isSilence, isSupportedAudio, isUnreliableText, NARROWBAND_DROP_DB } from '../src/speech';

describe('voz', () => {
  it('mide el volumen: silencio frente a señal', () => {
    expect(audioLevel(new Float32Array(16000)).peakDb).toBe(-120);
    const tone = Float32Array.from({ length: 16000 }, (_, i) => 0.5 * Math.sin(i / 5));
    const { peakDb, rmsDb } = audioLevel(tone);
    expect(peakDb).toBeCloseTo(-6, 0);
    expect(rmsDb).toBeLessThan(peakDb);
  });
  it('un audio casi mudo no se pasa al modelo (con silencio se inventa palabras)', () => {
    expect(isSilence({ peakDb: -42, rmsDb: -54.9 })).toBe(true); // nota real del 26-11: devolvió 3 letras
    expect(isSilence({ peakDb: -17.1, rmsDb: -43 })).toBe(true); // nota real del 27-11
    expect(isSilence({ peakDb: -4, rmsDb: -22.6 })).toBe(false);
    expect(isSilence({ peakDb: -7.6, rmsDb: -27.7 })).toBe(false);
  });
  it('detecta el audio en calidad de llamada (Bluetooth): nada por encima de 4 kHz', () => {
    // Ruido determinista de banda ancha frente al mismo ruido sin agudos (media móvil = filtro paso bajo).
    let seed = 7;
    const noise = Float32Array.from({ length: 32000 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.6);
    const tone = (hz: number) => Float32Array.from({ length: 32000 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * hz * i) / 16000));
    const low = tone(800);
    const narrow = Float32Array.from(tone(2500), (v, i) => v + 0.2 * low[i]!);
    expect(bandDropDb(noise)).toBeLessThan(10);
    expect(bandDropDb(narrow)).toBeGreaterThan(NARROWBAND_DROP_DB);
  });
  it('descarta muletillas e inglés inventado, no el español', () => {
    expect(isUnreliableText('I should not just.')).toBe(true); // salió de una nota real en calidad de llamada
    expect(isUnreliableText('Yeah.')).toBe(true);
    expect(isUnreliableText('Mm-hmm.')).toBe(true);
    expect(isUnreliableText('He comido un plátano y un yogur')).toBe(false);
    expect(isUnreliableText('Sí')).toBe(false);
    expect(isUnreliableText('Un wrap de pollo con corn flakes')).toBe(false);
    expect(isUnreliableText('Whey protein')).toBe(false);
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
