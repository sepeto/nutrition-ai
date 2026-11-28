// Media de fuentes web para alimentos investigados: coherencia, duplicadas, atípicas y mínimo de fuentes.
import { describe, expect, it } from 'vitest';
import { averageSources, isCoherent } from '../src/research';
import { closestId } from '../src/meals';
import { clock, mealTypeAt, nutritionDay } from '../src/time';

const src = (url: string, kcal: number, p: number, c: number, f: number) => ({ title: url, url, per100: { kcal, proteinG: p, carbsG: c, fatG: f } });

describe('alimentos investigados', () => {
  it('hace la media de 3 fuentes coherentes de webs distintas', () => {
    const r = averageSources([src('https://bedca.net/a', 92, 16, 3, 1.4), src('https://fatsecret.es/b', 98, 17, 3.1, 1.6), src('https://www.usda.gov/c', 95, 16.5, 2.9, 1.5)]);
    expect(r.per100).toEqual({ kcal: 95, proteinG: 16.5, carbsG: 3, fatG: 1.5 });
    expect(r.verdicts.every((v) => v.used)).toBe(true);
  });

  it('descarta la fuente cuyas kcal no cuadran con sus macros (caso Wafers 0 %)', () => {
    expect(isCoherent({ kcal: 118, proteinG: 7, carbsG: 70, fatG: 20 })).toBe(false);
    const r = averageSources([src('https://a.es/x', 118, 7, 70, 20), src('https://b.es/x', 95, 16, 3, 1.5), src('https://c.es/x', 97, 16.4, 3, 1.6)]);
    expect(r.verdicts[0]).toMatchObject({ used: false });
    expect(r.per100?.kcal).toBe(96);
  });

  it('descarta la fuente atípica frente a la mediana de las demás', () => {
    const r = averageSources([src('https://a.es', 100, 20, 0, 2.2), src('https://b.es', 104, 21, 0, 2.3), src('https://c.es', 250, 20, 0, 18.9)]);
    expect(r.verdicts[2]).toMatchObject({ used: false });
    expect(r.per100?.kcal).toBe(102);
  });

  it('no cuenta dos veces la misma web y exige al menos 2 fuentes válidas', () => {
    const r = averageSources([src('https://www.a.es/1', 100, 20, 0, 2.2), src('https://a.es/2', 101, 20, 0, 2.3)]);
    expect(r.per100).toBeNull();
    expect(r.verdicts[1]?.reason).toMatch(/misma web/);
  });
});

describe('día nutricional (7:00 a 7:00)', () => {
  it('lo de madrugada cuenta para el día anterior, con minutos de 1440 en adelante', () => {
    // 00:30 UTC = 01:30 en Madrid (invierno)
    expect(nutritionDay(new Date('2026-11-24T00:30:00Z'), 'Europe/Madrid')).toEqual({ date: '2026-11-23', minutes: 1530 });
    expect(nutritionDay(new Date('2026-11-24T06:00:00Z'), 'Europe/Madrid')).toEqual({ date: '2026-11-24', minutes: 420 });
    expect(clock(1530)).toBe('01:30');
  });

  it('deduce el tipo de comida por la hora de reloj', () => {
    expect(mealTypeAt(8 * 60 + 30)).toBe('BREAKFAST');
    expect(mealTypeAt(14 * 60)).toBe('LUNCH');
    expect(mealTypeAt(17 * 60 + 30)).toBe('SNACK');
    expect(mealTypeAt(1440 + 60)).toBe('DINNER');
  });
});

describe('ids mal copiados por el modelo', () => {
  const ids = ['cmwrufsik0001s0qc', 'cmwrufsik0002s0qc', 'cmwtdeiyq003js03b'];
  it('repara una letra de menos si hay un único candidato', () => {
    expect(closestId('cmwufsik0001s0qc', ids)).toBe('cmwrufsik0001s0qc');
  });
  it('no adivina si hay varios candidatos igual de cerca', () => {
    expect(closestId('cmwrufsik000Xs0qc', ids)).toBe('cmwrufsik000Xs0qc');
  });
});

describe('bebidas con alcohol', () => {
  it('sin graduación no cuadran; con ella sí (7 kcal por gramo de alcohol)', () => {
    const cerveza = { kcal: 43, proteinG: 0.5, carbsG: 3.6, fatG: 0 };
    expect(isCoherent(cerveza)).toBe(false);
    expect(isCoherent({ ...cerveza, alcoholVol: 5 })).toBe(true);
    expect(isCoherent({ kcal: 85, proteinG: 0.1, carbsG: 2.6, fatG: 0, alcoholVol: 13 })).toBe(true); // vino tinto
    expect(isCoherent({ kcal: 222, proteinG: 0, carbsG: 0, fatG: 0, alcoholVol: 40 })).toBe(true); // ginebra
    expect(isCoherent({ kcal: 265, proteinG: 0, carbsG: 25, fatG: 0, alcoholVol: 30 })).toBe(true); // licor café
  });

  it('la graduación no sirve de comodín: kcal imposibles o grados absurdos se rechazan', () => {
    expect(isCoherent({ kcal: 300, proteinG: 0.5, carbsG: 3.6, fatG: 0, alcoholVol: 5 })).toBe(false);
    expect(isCoherent({ kcal: 43, proteinG: 0.5, carbsG: 3.6, fatG: 0, alcoholVol: 120 })).toBe(false);
    expect(isCoherent({ kcal: 95, proteinG: 16, carbsG: 3, fatG: 1.5, alcoholVol: 40 })).toBe(false); // pescado con 40 grados
  });

  it('una cerveza investigada con su graduación se guarda con la media de sus fuentes', () => {
    const beer = (url: string, kcal: number, c: number) => ({ title: url, url, per100: { kcal, proteinG: 0.4, carbsG: c, fatG: 0, alcoholVol: 5.5 } });
    const r = averageSources([beer('https://a.es', 45, 3.4), beer('https://b.es', 44, 3.2), beer('https://c.es', 46, 3.5)]);
    expect(r.verdicts.every((v) => v.used)).toBe(true);
    expect(r.per100).toMatchObject({ kcal: 45, fatG: 0 });
  });
});
