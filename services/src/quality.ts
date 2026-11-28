// Calidad de la dieta en una semana: contadores por etiquetas (plantas distintas, fermentados, fruta y verdura,
// legumbres, pescado azul, ultraprocesados, alcohol) y media diaria de seis micronutrientes frente a su referencia.
// Sin LLM: son recuentos y sumas sobre lo registrado. Cada indicador lleva su COBERTURA (qué parte de las kcal comidas
// viene de alimentos con ese dato); por debajo de `COVERAGE_COMPLETE` la cifra es un mínimo («≥»).
// También el etiquetado en bloque del catálogo (`npm run catalogo:etiquetas`).
import { prisma, type Prisma } from '@nutrition/database';
import {
  ALCOHOL_UNIT_G, FRUIT_VEG_DAY_REFERENCE, FRUIT_VEG_SERVING_G, MICRO_KEYS, MICRO_REFERENCE, PLANTS_WEEK_TARGET,
  type Covered, type FoodTag, type Micros, type WeeklyQualityDTO,
} from '@nutrition/shared';
import { microsOf, toFoodDTO } from './catalog';
import { alcoholVolFor, tagFood } from './foodTags';
import { alcoholGrams, sourcesAlcoholVol } from './research';
import { addDays } from './time';

/** Con menos cobertura que esta, la cifra se da como mínimo («≥»). Es el mismo umbral que usan los extras del día. */
export const COVERAGE_COMPLETE = 0.85;

/** Un ingrediente comido, con lo que el catálogo sabe de su alimento. */
export interface QualityItem {
  mealId: string;
  date: string;
  grams: number;
  kcal: number;
  food: { tags: readonly string[]; plants: readonly string[]; tagsReviewed: boolean; novaGroup: number | null; alcoholVol: number | null; micro100: Micros };
}

const r1 = (n: number) => Math.round(n * 10) / 10;
/** Hierro, B12 y vitamina D se mueven en unidades pequeñas: un decimal. El resto, enteros. */
const MICRO_DECIMALS: Partial<Record<keyof Micros, number>> = { ironMg: 1, vitB12Ug: 1, vitDUg: 1 };

/** Calidad de una semana a partir de sus ingredientes. Pura: se testea sola. */
export function weeklyQuality(items: QualityItem[], from: string, to: string): WeeklyQualityDTO {
  const totalKcal = items.reduce((s, i) => s + i.kcal, 0);
  const totalGrams = items.reduce((s, i) => s + i.grams, 0);
  // Igual que los extras: la cobertura se mide en kcal; si lo comido no tiene kcal (agua, café), por peso.
  const weight = (i: QualityItem) => (totalKcal > 0 ? i.kcal : i.grams);
  const whole = totalKcal > 0 ? totalKcal : totalGrams;
  const covered = (known: (i: QualityItem) => boolean): Covered => {
    const coverage = whole > 0 ? Math.round((items.filter(known).reduce((s, i) => s + weight(i), 0) / whole) * 100) / 100 : 0;
    return { coverage, atLeast: coverage < COVERAGE_COMPLETE };
  };
  const has = (tag: FoodTag) => (i: QualityItem) => i.food.tags.includes(tag);
  const meals = (tag: FoodTag) => new Set(items.filter(has(tag)).map((i) => i.mealId)).size;
  const daysWithData = new Set(items.map((i) => i.date)).size;
  const perDay = (n: number) => (daysWithData > 0 ? n / daysWithData : 0);
  const tagged = covered((i) => i.food.tagsReviewed);

  const plantNames = [...new Set(items.flatMap((i) => i.food.plants))].sort();
  const fruitVegGrams = items.filter(has('FRUIT_VEG')).reduce((s, i) => s + i.grams, 0);
  const ultraKcal = items.filter((i) => i.food.novaGroup === 4).reduce((s, i) => s + i.kcal, 0);
  const alcoholG = items.reduce((s, i) => s + (alcoholGrams(i.food.alcoholVol) * i.grams) / 100, 0);

  return {
    from, to, daysWithData,
    plants: { count: plantNames.length, target: PLANTS_WEEK_TARGET, names: plantNames, ...tagged },
    fermented: { servings: items.filter(has('FERMENTED')).length, ...tagged },
    fruitVeg: { servingsPerDay: r1(perDay(fruitVegGrams / FRUIT_VEG_SERVING_G)), reference: FRUIT_VEG_DAY_REFERENCE, ...tagged },
    legumes: { times: meals('LEGUME'), ...tagged },
    oilyFish: { times: meals('OILY_FISH'), ...tagged },
    ultraProcessed: { pctKcal: totalKcal > 0 ? Math.round((ultraKcal / totalKcal) * 100) : 0, ...covered((i) => i.food.novaGroup !== null) },
    // Se sabe el alcohol de un alimento si tiene graduación guardada, o si está revisado y no es una bebida con alcohol.
    alcohol: { units: r1(alcoholG / ALCOHOL_UNIT_G), ...covered((i) => i.food.alcoholVol !== null || (i.food.tagsReviewed && !i.food.tags.includes('ALCOHOL'))) },
    micros: MICRO_KEYS.map((key) => {
      const total = items.reduce((s, i) => s + ((i.food.micro100[key] ?? 0) * i.grams) / 100, 0);
      const p = 10 ** (MICRO_DECIMALS[key] ?? 0);
      const dailyAvg = Math.round(perDay(total) * p) / p;
      const reference = MICRO_REFERENCE[key];
      return { key, dailyAvg, reference, pct: Math.round((dailyAvg / reference) * 100), ...covered((i) => i.food.micro100[key] !== null) };
    }),
  };
}

/** Calidad de los 7 días que terminan en `endDate` (incluido) para un usuario. */
export async function getWeekQuality(userId: string, endDate: string): Promise<WeeklyQualityDTO> {
  const from = addDays(endDate, -6);
  const rows = await prisma.mealItem.findMany({
    where: { removedAt: null, meal: { userId, deletedAt: null, localDate: { gte: from, lte: endDate } } },
    include: { food: true, meal: { select: { localDate: true } } },
  });
  const items = rows.map((r): QualityItem => ({
    mealId: r.mealId, date: r.meal.localDate, grams: r.gramsConfirmed, kcal: r.kcal,
    food: { tags: r.food.tags, plants: r.food.plants, tagsReviewed: r.food.tagsReviewed, novaGroup: r.food.novaGroup, alcoholVol: r.food.alcoholVol, micro100: microsOf(r.food) },
  }));
  return weeklyQuality(items, from, endDate);
}

/**
 * Etiqueta por palabras clave los alimentos del catálogo que nadie ha revisado (lo ya etiquetado, a mano o por una
 * pasada anterior, no se toca) y rellena la graduación de las bebidas con alcohol que no la tengan: la de sus fuentes
 * si es un alimento investigado, o la que explican sus kcal. Se puede relanzar. `where` lo limita a parte del catálogo (tests).
 *
 * `redo` (`--rehacer`, para cuando cambian las reglas de `foodTags.ts`): vuelve a etiquetar también lo ya revisado, salvo
 * el catálogo base (`source: CATALOG`), que se etiqueta a mano en la semilla. Solo escribe lo que cambia; lo que el
 * etiquetador no reconoce se deja como estaba. Si una bebida deja de ser «con alcohol» y su graduación era la deducida
 * de las kcal (no declarada), se quita.
 */
export async function tagCatalog(log: (line: string) => void = () => undefined, where: Prisma.FoodCatalogWhereInput = {}, opts: { redo?: boolean } = {}): Promise<{ total: number; reviewed: number; tagged: number; unrecognized: number; alcoholFilled: number; withMicros: number; retagged: number }> {
  const rows = await prisma.foodCatalog.findMany({ where, orderBy: { normalizedName: 'asc' } });
  let alcoholFilled = 0;
  let retagged = 0;
  const unrecognized: string[] = [];
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  const label = (tags: readonly string[], plants: readonly string[]) => [tags.join(', ') || 'sin etiquetas', ...(plants.length ? [`plantas: ${plants.join(', ')}`] : [])].join(' · ');
  for (const f of rows) {
    const again = Boolean(opts.redo) && f.tagsReviewed && f.source !== 'CATALOG';
    const t = f.tagsReviewed && !again ? null : tagFood(f.name);
    if (t && !t.recognized && !again) unrecognized.push(f.name);
    // En una repasada solo cuenta lo que de verdad cambia.
    const relabel = t?.recognized && !(again && same(t.tags, f.tags) && same(t.plants, f.plants)) ? t : null;
    const tags = relabel ? relabel.tags : f.tags;
    const per100 = toFoodDTO(f).per100;
    const declared = Array.isArray(f.sources) ? sourcesAlcoholVol(f.sources as { per100?: { alcoholVol?: number | null } }[]) : null;
    // Graduación deducida de las kcal por una etiqueta ALCOHOL que ya no lleva: fuera.
    const stale = again && relabel !== null && f.alcoholVol !== null && f.tags.includes('ALCOHOL') && !tags.includes('ALCOHOL') && declared === null && f.alcoholVol === alcoholVolFor(['ALCOHOL'], per100, null);
    const alcoholVol = stale ? null : f.alcoholVol ?? alcoholVolFor(tags, per100, declared);
    const data = { ...(relabel ? { tags: relabel.tags, plants: relabel.plants, tagsReviewed: true } : {}), ...(alcoholVol !== f.alcoholVol ? { alcoholVol } : {}) };
    if (!Object.keys(data).length) continue;
    await prisma.foodCatalog.update({ where: { id: f.id }, data });
    if ('alcoholVol' in data && alcoholVol !== null) alcoholFilled++;
    if (again && relabel) retagged++;
    log(`${again && relabel ? '↻' : '✓'}  ${f.name}: ${[...(again && relabel ? [`${label(f.tags, f.plants)}  →  ${label(relabel.tags, relabel.plants)}`] : relabel ? [label(relabel.tags, relabel.plants)] : []), ...('alcoholVol' in data ? [alcoholVol === null ? 'graduación quitada' : `${alcoholVol} % vol`] : [])].join(' · ')}`);
  }
  for (const name of unrecognized) log(`?  ${name}: no se reconoce por el nombre, queda sin revisar`);
  const after = await prisma.foodCatalog.findMany({ where, select: { tags: true, plants: true, tagsReviewed: true, iron100: true, calcium100: true, vitB12100: true, vitD100: true, potassium100: true, magnesium100: true } });
  return {
    total: after.length,
    reviewed: after.filter((f) => f.tagsReviewed).length,
    tagged: after.filter((f) => f.tags.length > 0 || f.plants.length > 0).length,
    unrecognized: unrecognized.length,
    alcoholFilled,
    retagged,
    withMicros: after.filter((f) => Object.values(microsOf(f)).some((v) => v !== null)).length,
  };
}
