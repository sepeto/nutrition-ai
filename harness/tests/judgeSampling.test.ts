// Muestreo de los jueces: qué turnos se evalúan. Sin modelo.
import { describe, expect, it } from 'vitest';
import { shouldJudge } from '../src/judges/judge';

describe('muestreo de los jueces', () => {
  it('un turno con algún fallo se juzga siempre, aunque el muestreo sea cero', () => {
    expect(shouldJudge(true, 0, 0.99)).toBe(true);
  });

  it('el resto se juzga solo en la fracción configurada', () => {
    expect(shouldJudge(false, 0.15, 0.149)).toBe(true);
    expect(shouldJudge(false, 0.15, 0.15)).toBe(false);
    expect(shouldJudge(false, 0, 0)).toBe(false);
    expect(shouldJudge(false, 1, 0.999)).toBe(true);
  });

  it('a la larga sale la proporción pedida', () => {
    let judged = 0;
    for (let i = 0; i < 1000; i++) if (shouldJudge(false, 0.15, i / 1000)) judged++;
    expect(judged).toBe(150);
  });
});
