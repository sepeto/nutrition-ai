import { describe, expect, it } from 'vitest';
import { buildTimeline, kcalByMacro, macrosFor, sumMacros } from '../src/nutrition';
import { addDays, localParts } from '../src/time';

const rice = { kcal: 130, proteinG: 2.7, carbsG: 28, fatG: 0.3 };

describe('cálculo nutricional', () => {
  it('escala los valores por 100 g a los gramos servidos', () => {
    expect(macrosFor(rice, 200)).toEqual({ kcal: 260, proteinG: 5.4, carbsG: 56, fatG: 0.6 });
  });

  it('suma macros de varios ingredientes', () => {
    expect(sumMacros([macrosFor(rice, 100), macrosFor(rice, 50)])).toEqual({ kcal: 195, proteinG: 4.1, carbsG: 42, fatG: 0.5 });
  });

  it('reparte las kcal por macro sumando exactamente las kcal del alimento', () => {
    const m = macrosFor(rice, 200);
    const s = kcalByMacro(m);
    expect(s.protein + s.carbs + s.fat).toBeCloseTo(m.kcal, 0);
    expect(s.carbs).toBeGreaterThan(s.protein);
  });

  it('no divide por cero con un alimento sin macros (café)', () => {
    expect(kcalByMacro({ kcal: 2, proteinG: 0, carbsG: 0, fatG: 0 })).toEqual({ protein: 0, carbs: 0, fat: 0 });
  });

  it('acumula la línea temporal en orden cronológico aunque llegue desordenada', () => {
    const t = buildTimeline([
      { localMinutes: 14 * 60, totals: macrosFor(rice, 200) },
      { localMinutes: 8 * 60, totals: macrosFor(rice, 100) },
    ]);
    expect(t.map((p) => p.minutes)).toEqual([480, 840]);
    expect(t[1]!.kcal).toBe(390);
  });
});

describe('fechas en zona del usuario', () => {
  it('una comida a las 23:30 UTC ya es el día siguiente en Madrid', () => {
    expect(localParts(new Date('2026-11-22T23:30:00Z'), 'Europe/Madrid')).toEqual({ date: '2026-11-23', minutes: 30 });
  });
  it('suma y resta días cruzando meses', () => {
    expect(addDays('2026-11-01', -1)).toBe('2026-10-31');
  });
});
