// Fibra, azúcares, grasa saturada y sal: limpieza de datos, suma con cobertura, media de fuentes web y lectura de la
// etiqueta de Open Food Facts (ingredientes, alérgenos, NOVA). Todo puro: sin base de datos ni red.
import { describe, expect, it } from 'vitest';
import { offLabel, offMacros } from '../src/catalog';
import { cleanExtras, extraReferences, extrasFor } from '../src/nutrition';
import { averageSources } from '../src/research';

// Micronutrientes de la etiqueta: sus casos están en quality.test.ts; aquí los productos no los traen.
const NO_MICRO_COLUMNS = { iron100: null, calcium100: null, vitB12100: null, vitD100: null, potassium100: null, magnesium100: null };
const pan = { kcal: 265, proteinG: 9, carbsG: 49, fatG: 3.2 };

describe('extras de un alimento', () => {
  it('lo que no se sabe queda en null, no en 0', () => {
    expect(cleanExtras(pan, { fiberG: 2.7 })).toEqual({ fiberG: 2.7, sugarsG: null, satFatG: null, saltG: null });
    expect(cleanExtras(pan, null)).toEqual({ fiberG: null, sugarsG: null, satFatG: null, saltG: null });
    expect(cleanExtras(pan, { fiberG: '', saltG: 'n/d' as unknown as number })).toEqual({ fiberG: null, sugarsG: null, satFatG: null, saltG: null });
  });
  it('descarta lo imposible: más azúcares que hidratos, más saturadas que grasa, negativos', () => {
    const e = cleanExtras(pan, { sugarsG: 80, satFatG: 9, fiberG: -1, saltG: 1.2 });
    expect(e).toEqual({ fiberG: null, sugarsG: null, satFatG: null, saltG: 1.2 });
  });
  it('tolera el redondeo de etiqueta (3,4 g de saturadas con 3,2 g de grasa)', () => {
    expect(cleanExtras(pan, { satFatG: 3.4 }).satFatG).toBe(3.2);
  });
});

describe('suma de extras', () => {
  const full = { fiberG: 2, sugarsG: 5, satFatG: 1, saltG: 1 };
  const none = { fiberG: null, sugarsG: null, satFatG: null, saltG: null };
  it('suma por gramos y la cobertura es la parte de las kcal con dato', () => {
    const r = extrasFor([
      { grams: 200, kcal: 300, extra100: full },
      { grams: 100, kcal: 100, extra100: none },
    ]);
    expect(r.fiberG).toEqual({ g: 4, coverage: 0.75 });
    expect(r.saltG).toEqual({ g: 2, coverage: 0.75 });
  });
  it('cada extra lleva su propia cobertura', () => {
    const r = extrasFor([
      { grams: 100, kcal: 100, extra100: { ...none, sugarsG: 10 } },
      { grams: 100, kcal: 100, extra100: full },
    ]);
    expect(r.sugarsG).toEqual({ g: 15, coverage: 1 });
    expect(r.fiberG).toEqual({ g: 2, coverage: 0.5 });
  });
  it('sin ingredientes o sin datos: cero con cobertura cero', () => {
    expect(extrasFor([]).fiberG).toEqual({ g: 0, coverage: 0 });
    expect(extrasFor([{ grams: 100, kcal: 50, extra100: none }]).saltG).toEqual({ g: 0, coverage: 0 });
  });
  it('referencias del día: saturadas al 10 % de las kcal del objetivo', () => {
    expect(extraReferences({ kcal: 2200, proteinG: 150, carbsG: 230, fatG: 70 })).toEqual({ fiberMinG: 25, satFatMaxG: 24, saltMaxG: 5 });
  });
});

describe('alimentos investigados', () => {
  it('cada extra es la media de las fuentes que lo dan', () => {
    const base = { kcal: 100, proteinG: 5, carbsG: 15, fatG: 2 };
    const r = averageSources([
      { title: 'a', url: 'https://a.es/x', per100: { ...base, fiberG: 2, saltG: 0.2 } },
      { title: 'b', url: 'https://b.es/x', per100: { ...base, fiberG: 4 } },
      { title: 'c', url: 'https://c.es/x', per100: base },
    ]);
    expect(r.per100?.kcal).toBe(100);
    expect(r.extra100).toEqual({ fiberG: 3, sugarsG: null, satFatG: null, saltG: 0.2 });
  });
});

describe('etiqueta de Open Food Facts', () => {
  const product = {
    code: '8410000000000', product_name_es: 'Galletas',
    nutriments: { 'energy-kcal_100g': 450, proteins_100g: 7, carbohydrates_100g: 70, fat_100g: 15, fiber_100g: '3.5', sugars_100g: 22, 'saturated-fat_100g': 7, salt_100g: 0.8 },
    ingredients_text_es: 'Harina de _trigo_,  azúcar, aceite de girasol, _leche_ en polvo.',
    allergens_tags: ['en:gluten', 'en:milk'], traces_tags: ['en:nuts', 'en:sesame-seeds'], nova_group: 4,
  };
  it('lee extras, ingredientes, alérgenos en español, trazas y NOVA', () => {
    const per100 = offMacros(product)!;
    expect(offLabel(product, per100)).toEqual({
      fiber100: 3.5, sugars100: 22, satFat100: 7, salt100: 0.8,
      ingredients: 'Harina de trigo, azúcar, aceite de girasol, leche en polvo.',
      allergens: ['gluten', 'leche'], traces: ['frutos secos', 'sésamo'], novaGroup: 4, ...NO_MICRO_COLUMNS,
    });
  });
  it('un producto sin esos datos queda sin ellos, no a cero', () => {
    const bare = { nutriments: { 'energy-kcal_100g': 40, proteins_100g: 3, carbohydrates_100g: 5, fat_100g: 1 } };
    expect(offLabel(bare, offMacros(bare)!)).toEqual({ fiber100: null, sugars100: null, satFat100: null, salt100: null, ingredients: null, allergens: [], traces: [], novaGroup: null, ...NO_MICRO_COLUMNS });
  });
  it('macros imposibles no entran', () => {
    expect(offMacros({ nutriments: { 'energy-kcal_100g': 118, proteins_100g: 30, carbohydrates_100g: 60, fat_100g: 15 } })).toBeNull();
  });
});

describe('Open Food Facts: bebidas con alcohol', () => {
  const beer = { 'energy-kcal_100g': 45, proteins_100g: 0.4, carbohydrates_100g: 3.4, fat_100g: 0 };
  it('importa una cerveza con su graduación declarada', () => {
    expect(offMacros({ nutriments: { ...beer, alcohol_100g: 5.5 } })).toEqual({ kcal: 45, proteinG: 0.4, carbsG: 3.4, fatG: 0 });
  });
  it('si no trae graduación pero es bebida alcohólica, la deduce de las kcal que faltan', () => {
    expect(offMacros({ nutriments: beer, categories_tags: ['en:beverages', 'en:alcoholic-beverages', 'en:beers'] })).not.toBeNull();
  });
  it('sin graduación y sin ser bebida alcohólica, sigue rechazando lo que no cuadra', () => {
    expect(offMacros({ nutriments: beer })).toBeNull();
    expect(offMacros({ nutriments: beer, categories_tags: ['en:snacks'] })).toBeNull();
  });
});
