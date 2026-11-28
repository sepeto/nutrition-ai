// Calidad de la dieta, en puro (sin base de datos ni red): etiquetado por palabras clave con sus falsos positivos típicos,
// contadores semanales con datos concretos, cobertura parcial («≥»), unidades de alcohol, % de ultraprocesados,
// micronutrientes frente a la referencia y conversión de unidades de Open Food Facts.
import { describe, expect, it } from 'vitest';
import { MICRO_REFERENCE, NO_MICROS, type Micros } from '@nutrition/shared';
import { offLabel, offMicros } from '../src/catalog';
import { alcoholVolFor, qualityColumns, tagFood } from '../src/foodTags';
import { weeklyQuality, type QualityItem } from '../src/quality';

const tags = (name: string) => tagFood(name).tags;
const plants = (name: string) => tagFood(name).plants;

describe('etiquetado por palabras clave', () => {
  it('reconoce cada grupo y las plantas que lleva', () => {
    expect(tagFood('Lentejas con chorizo')).toEqual({ tags: ['LEGUME'], plants: ['lenteja'], recognized: true });
    expect(tagFood('Judías verdes salteadas')).toEqual({ tags: ['FRUIT_VEG'], plants: ['judia verde'], recognized: true });
    expect(tagFood('Garbanzos con espinacas')).toEqual({ tags: ['LEGUME'], plants: ['espinaca', 'garbanzo'], recognized: true });
    expect(tagFood('Nueces')).toEqual({ tags: ['NUTS_SEEDS'], plants: ['nuez'], recognized: true });
    expect(tagFood('Mantequilla de cacahuete')).toMatchObject({ tags: ['NUTS_SEEDS'], plants: ['cacahuete'] });
    expect(tagFood('Pasta integral')).toMatchObject({ tags: ['WHOLE_GRAIN'], plants: ['trigo integral'] });
    expect(tagFood('Arroz integral cocido')).toMatchObject({ tags: ['WHOLE_GRAIN'], plants: ['arroz integral'] });
    expect(tagFood('Copos de avena integral')).toMatchObject({ tags: ['WHOLE_GRAIN'], plants: ['avena'] });
    expect(tags('Sardinas en aceite de oliva (Cuca)')).toEqual(['OILY_FISH']);
    expect(tags('Kéfir')).toEqual(['FERMENTED']);
    expect(tags('Queso manchego curado')).toEqual(['FERMENTED']);
    expect(tags('Gin tonic')).toEqual(['ALCOHOL']);
    expect(tags('Tinto de verano')).toEqual(['ALCOHOL']);
    expect(tagFood('Ensalada de atún')).toMatchObject({ tags: ['FRUIT_VEG', 'OILY_FISH'], plants: [] });
  });

  it('un derivado no es la planta', () => {
    expect(tagFood('Leche de almendras')).toEqual({ tags: [], plants: [], recognized: true });
    expect(tagFood('Bebida de avena')).toEqual({ tags: [], plants: [], recognized: true });
    expect(tagFood('Zumo de naranja')).toEqual({ tags: [], plants: [], recognized: true });
    expect(tagFood('Yogur sabor fresa')).toEqual({ tags: ['FERMENTED'], plants: [], recognized: true });
    expect(tagFood('Atún en aceite de girasol')).toEqual({ tags: ['OILY_FISH'], plants: [], recognized: true });
    expect(plants('Galletas de avena')).toEqual([]);
    expect(plants('Salsa de soja')).toEqual([]);
  });

  it('falsos positivos típicos', () => {
    expect(tags('Pan blanco')).toEqual([]);
    expect(tags('Queso fresco')).toEqual([]);
    expect(tagFood('Refresco de cola')).toEqual({ tags: [], plants: [], recognized: true }); // «cola» no es «col»
    expect(plants('Pasta cocida')).toEqual([]); // «pasta» no es «pasa»
    expect(tags('Cerveza sin alcohol')).toEqual([]);
    expect(tags('Cerveza 0,0')).toEqual([]);
    expect(tags('Pollo al vino')).toEqual([]);
    expect(tags('Vinagre de vino')).toEqual([]);
    expect(tags('Clara de huevo')).toEqual([]);
  });

  it('límite de palabra en los derivados: «aguacate» no es «agua» ni «nectarina» es «néctar»', () => {
    expect(tagFood('Aguacate')).toEqual({ tags: ['FRUIT_VEG'], plants: ['aguacate'], recognized: true });
    expect(tagFood('Nectarina')).toEqual({ tags: ['FRUIT_VEG'], plants: ['nectarina'], recognized: true });
    expect(tagFood('Tostada con aguacate')).toMatchObject({ tags: [], plants: ['aguacate'] });
    expect(tagFood('Néctar de melocotón')).toMatchObject({ tags: [], plants: [] }); // el néctar sí es un derivado
    expect(tagFood('Agua con limón')).toMatchObject({ tags: [] });
  });

  it('refrescos de marca o «sabor»: no son la fruta de su nombre', () => {
    for (const name of ['Fanta Naranja', 'Fanta limón zero', 'Kas naranja', 'Aquarius limón', 'Schweppes limón', 'Trina manzana', 'Refresco de naranja', 'Refresco sabor naranja', 'Gaseosa sabor manzana']) {
      expect(tagFood(name), name).toEqual({ tags: [], plants: [], recognized: true });
    }
    expect(tags('Naranja')).toEqual(['FRUIT_VEG']);
  });

  it('«integral» solo cuenta junto a un cereal o algo hecho de cereal', () => {
    expect(tagFood('Azúcar moreno integral de caña')).toEqual({ tags: [], plants: [], recognized: true });
    expect(tags('Yogur integral')).toEqual(['FERMENTED']);
    expect(tagFood('Pan integral')).toMatchObject({ tags: ['WHOLE_GRAIN'], plants: ['trigo integral'] });
    expect(tagFood('Macarrones integrales')).toMatchObject({ tags: ['WHOLE_GRAIN'], plants: ['trigo integral'] });
    expect(tagFood('Harina integral de trigo')).toMatchObject({ tags: ['WHOLE_GRAIN'], plants: ['trigo integral'] });
    expect(tagFood('Arroz basmati integral')).toMatchObject({ tags: ['WHOLE_GRAIN'], plants: ['arroz integral'] });
    expect(tagFood('Cereales integrales')).toMatchObject({ tags: ['WHOLE_GRAIN'] });
    expect(tagFood('Avena integral')).toMatchObject({ tags: ['WHOLE_GRAIN'], plants: ['avena'] });
  });

  it('alcohol y fermentado como ingrediente de un elaborado no cuentan', () => {
    for (const name of ['Cóctel de gambas', 'Levadura de cerveza', 'Carrillera en salsa de vino tinto', 'Solomillo con salsa de oporto', 'Helado de ron con pasas', 'Tarta al whisky', 'Helado de yogur', 'Salsa de yogur', 'Caña de lomo', 'Miel de caña', 'Tercio de pizza']) {
      expect(tagFood(name), name).toMatchObject({ tags: [], recognized: true });
    }
    expect(tagFood('Cóctel de frutos secos')).toEqual({ tags: ['NUTS_SEEDS'], plants: [], recognized: true });
    expect(tags('Cóctel de ron')).toEqual(['ALCOHOL']); // ahí cuenta el ron
    expect(tags('Mojito')).toEqual(['ALCOHOL']);
    expect(tags('Té kombucha')).toEqual(['FERMENTED']); // una bebida no es un elaborado: sigue siendo kombucha
    expect(tags('Yogur con fresas')).toEqual(['FERMENTED']);
  });

  it('la nuez moscada es una especia, no un fruto seco', () => {
    expect(tagFood('Nuez moscada')).toEqual({ tags: [], plants: ['nuez moscada'], recognized: true });
    expect(tags('Nueces peladas')).toEqual(['NUTS_SEEDS']);
  });

  it('bebidas con alcohol por su nombre de bar', () => {
    for (const name of ['Clara con limón', 'Caña', 'Caña de cerveza', 'Tercio', 'Tercio de cerveza', 'Quinto', 'Tinto de verano', 'Sidra', 'Vermut', 'Cava', 'Licor café', 'Licor de hierbas', 'Orujo', 'Gin tonic', 'Ron', 'Whisky', 'Chupito', 'Vino tinto', 'Cerveza sin gluten']) {
      expect(tags(name), name).toEqual(['ALCOHOL']);
    }
    for (const name of ['Cerveza sin', 'Cerveza 0,0', 'Cerveza sin alcohol', 'Cerveza tostada 0,0', 'Tinto de verano sin alcohol', 'Clara de huevo']) {
      expect(tags(name), name).toEqual([]);
    }
  });

  it('en un plato manda el ingrediente principal: la planta de después cuenta como variedad, no como ración', () => {
    expect(tagFood('Pollo con verduras')).toEqual({ tags: [], plants: [], recognized: true });
    expect(tagFood('Arroz con tomate')).toEqual({ tags: [], plants: ['tomate'], recognized: true });
    expect(tagFood('Yogur con fresas')).toEqual({ tags: ['FERMENTED'], plants: ['fresa'], recognized: true });
    expect(tagFood('Tortilla de patata')).toEqual({ tags: [], plants: ['patata'], recognized: true }); // la patata no es «5 al día»
  });

  it('lo que no se reconoce queda sin revisar, no «sin etiquetas»', () => {
    expect(tagFood('Xyzzy del chef')).toEqual({ tags: [], plants: [], recognized: false });
    expect(qualityColumns('Xyzzy del chef', { kcal: 100, proteinG: 5, carbsG: 10, fatG: 4 })).toEqual({ tags: [], plants: [], tagsReviewed: false, alcoholVol: null });
  });

  it('graduación: la declarada o, en una bebida con alcohol, la que explican sus kcal', () => {
    const gin = { kcal: 231, proteinG: 0, carbsG: 0, fatG: 0 };
    expect(alcoholVolFor(['ALCOHOL'], gin, 40)).toBe(40);
    expect(alcoholVolFor(['ALCOHOL'], gin)).toBe(41.8); // 231 kcal / 7 kcal por gramo / 0,789 g por ml
    expect(alcoholVolFor([], gin)).toBeNull();
    expect(alcoholVolFor(['ALCOHOL'], { kcal: 40, proteinG: 0, carbsG: 10, fatG: 0 })).toBeNull(); // no sobra ninguna kcal
    expect(qualityColumns('Ginebra', gin)).toEqual({ tags: ['ALCOHOL'], plants: [], tagsReviewed: true, alcoholVol: 41.8 });
  });
});

describe('Open Food Facts: micronutrientes', () => {
  it('convierte de gramos por 100 g a mg y µg', () => {
    expect(offMicros({ iron_100g: 0.0021, calcium_100g: 0.12, 'vitamin-b12_100g': 3.8e-7, 'vitamin-d_100g': '0.00000075', potassium_100g: 0.15, magnesium_100g: 0.011 }))
      .toEqual({ ironMg: 2.1, calciumMg: 120, vitB12Ug: 0.38, vitDUg: 0.75, potassiumMg: 150, magnesiumMg: 11 });
  });
  it('lo que no viene queda sin dato, y un valor imposible (error de unidades) también', () => {
    expect(offMicros({ calcium_100g: 0 })).toEqual({ ...NO_MICROS, calciumMg: 0 });
    expect(offMicros(undefined)).toEqual(NO_MICROS);
    expect(offMicros({ iron_100g: 2.1, calcium_100g: 120, potassium_100g: -1, magnesium_100g: 'n/d' })).toEqual(NO_MICROS); // subidos en mg, no en g
  });
  it('la etiqueta los trae en sus columnas', () => {
    const per100 = { kcal: 60, proteinG: 3, carbsG: 5, fatG: 3 };
    expect(offLabel({ nutriments: { calcium_100g: 0.12 } }, per100)).toMatchObject({ calcium100: 120, iron100: null, vitD100: null });
  });
});

describe('calidad de la semana', () => {
  const micro = (m: Partial<Micros> = {}): Micros => ({ ironMg: 0, calciumMg: 0, vitB12Ug: 0, vitDUg: 0, potassiumMg: 0, magnesiumMg: 0, ...m });
  const item = (mealId: string, date: string, grams: number, kcal: number, food: Partial<QualityItem['food']> = {}): QualityItem =>
    ({ mealId, date, grams, kcal, food: { tags: [], plants: [], tagsReviewed: true, novaGroup: 1, alcoholVol: null, micro100: micro(), ...food } });
  const lentils = { tags: ['LEGUME'], plants: ['lenteja'], micro100: micro({ ironMg: 3.3 }) };

  const week = [
    item('m1', '2026-11-23', 300, 350, lentils),
    item('m1', '2026-11-23', 160, 30, { tags: ['FRUIT_VEG'], plants: ['tomate'] }),
    item('m2', '2026-11-23', 125, 70, { tags: ['FERMENTED'], micro100: micro({ calciumMg: 120 }) }),
    item('m3', '2026-11-24', 150, 300, { tags: ['OILY_FISH'], micro100: micro({ vitDUg: 13, vitB12Ug: 2.8 }) }),
    item('m3', '2026-11-24', 240, 120, { tags: ['FRUIT_VEG'], plants: ['manzana'] }),
    item('m3', '2026-11-24', 330, 140, { tags: ['ALCOHOL'], novaGroup: 3, alcoholVol: 5 }),
    item('m4', '2026-11-24', 50, 220, { novaGroup: 4, micro100: NO_MICROS }), // galletas: sin micronutrientes conocidos
    item('m4', '2026-11-24', 100, 120, lentils),
  ];
  const q = weeklyQuality(week, '2026-11-18', '2026-11-24');

  it('cuenta plantas distintas, fermentados, legumbres y pescado azul', () => {
    expect(q).toMatchObject({ from: '2026-11-18', to: '2026-11-24', daysWithData: 2 });
    expect(q.plants).toEqual({ count: 3, target: 30, names: ['lenteja', 'manzana', 'tomate'], coverage: 1, atLeast: false }); // las lentejas, dos veces, son una planta
    expect(q.fermented).toEqual({ servings: 1, coverage: 1, atLeast: false });
    expect(q.legumes).toEqual({ times: 2, coverage: 1, atLeast: false }); // dos comidas con legumbre
    expect(q.oilyFish).toEqual({ times: 1, coverage: 1, atLeast: false });
  });

  it('fruta y verdura: raciones de 80 g por día con registro', () => {
    expect(q.fruitVeg).toEqual({ servingsPerDay: 2.5, reference: 5, coverage: 1, atLeast: false }); // 400 g / 80 g / 2 días
  });

  it('ultraprocesados: % de las kcal que son NOVA 4', () => {
    expect(q.ultraProcessed).toEqual({ pctKcal: 16, coverage: 1, atLeast: false }); // 220 de 1350 kcal
  });

  it('alcohol: unidades de 10 g de alcohol puro', () => {
    expect(q.alcohol).toEqual({ units: 1.3, coverage: 1, atLeast: false }); // 330 g al 5 % vol × 0,789 = 13 g
  });

  it('micronutrientes: media diaria frente a la referencia, y «≥» si falta el dato de parte de lo comido', () => {
    const by = Object.fromEntries(q.micros.map((m) => [m.key, m]));
    expect(q.micros.map((m) => m.key)).toEqual(['ironMg', 'calciumMg', 'vitB12Ug', 'vitDUg', 'potassiumMg', 'magnesiumMg']);
    // 400 g de lentejas × 3,3 mg = 13,2 mg en 2 días. Las galletas (220 de 1350 kcal) no tienen dato: cobertura 0,84.
    expect(by.ironMg).toEqual({ key: 'ironMg', dailyAvg: 6.6, reference: 14, pct: 47, coverage: 0.84, atLeast: true });
    expect(by.calciumMg).toMatchObject({ dailyAvg: 75, reference: 800, pct: 9 });
    expect(by.vitDUg).toMatchObject({ dailyAvg: 9.8, reference: 5, pct: 196 });
    expect(by.vitB12Ug).toMatchObject({ dailyAvg: 2.1, reference: MICRO_REFERENCE.vitB12Ug, pct: 84 });
  });

  it('cobertura parcial: alimentos sin revisar, sin NOVA o bebidas sin graduación', () => {
    const partial = weeklyQuality([
      item('a', '2026-11-24', 200, 300, lentils),
      item('a', '2026-11-24', 100, 100, { tagsReviewed: false, novaGroup: null, micro100: NO_MICROS }),
    ], '2026-11-18', '2026-11-24');
    expect(partial.plants).toMatchObject({ count: 1, coverage: 0.75, atLeast: true });
    expect(partial.legumes).toMatchObject({ times: 1, coverage: 0.75, atLeast: true });
    expect(partial.ultraProcessed).toEqual({ pctKcal: 0, coverage: 0.75, atLeast: true });
    expect(partial.alcohol).toEqual({ units: 0, coverage: 0.75, atLeast: true });

    const noVol = weeklyQuality([item('a', '2026-11-24', 100, 100, lentils), item('a', '2026-11-24', 200, 100, { tags: ['ALCOHOL'] })], '2026-11-18', '2026-11-24');
    expect(noVol.alcohol).toEqual({ units: 0, coverage: 0.5, atLeast: true }); // la bebida sin graduación no se puede contar
    expect(noVol.plants.coverage).toBe(1);
  });

  it('semana sin comidas: todo a cero y sin cobertura', () => {
    const empty = weeklyQuality([], '2026-11-18', '2026-11-24');
    expect(empty).toMatchObject({ daysWithData: 0, plants: { count: 0, coverage: 0 }, fruitVeg: { servingsPerDay: 0 }, ultraProcessed: { pctKcal: 0 }, alcohol: { units: 0 } });
    expect(empty.micros.every((m) => m.dailyAvg === 0 && m.pct === 0 && m.coverage === 0)).toBe(true);
  });
});
