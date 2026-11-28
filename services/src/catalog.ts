// Catálogo de alimentos: búsqueda local, importación desde Open Food Facts y altas estimadas.
import { prisma, type Tx, type FoodCatalog } from '@nutrition/database';
import type { Extras, FoodDTO, FoodSourceRef, Macros, Micros } from '@nutrition/shared';
import { qualityColumns } from './foodTags';
import { cleanExtras } from './nutrition';
import { impliedAlcoholVol, isCoherent, MAX_ALCOHOL_VOL } from './research';

export const normalizeFoodName = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9% ]/g, ' ').replace(/\s+/g, ' ').trim();

export const toFoodDTO = (f: FoodCatalog): FoodDTO => ({
  id: f.id, name: f.name, brand: f.brand, source: f.source,
  per100: { kcal: f.kcal100, proteinG: f.protein100, carbsG: f.carbs100, fatG: f.fat100 },
  extra100: { fiberG: f.fiber100, sugarsG: f.sugars100, satFatG: f.satFat100, saltG: f.salt100 },
  ingredients: f.ingredients, allergens: f.allergens, traces: f.traces, novaGroup: f.novaGroup,
  ...(Array.isArray(f.sources) ? { sources: (f.sources as unknown as FoodSourceRef[]).map((s) => ({ title: s.title, url: s.url })) } : {}),
});

/** Extras (fibra, azúcares, saturadas, sal) → columnas de FoodCatalog. */
export const extraColumns = (e: Extras) => ({ fiber100: e.fiberG, sugars100: e.sugarsG, satFat100: e.satFatG, salt100: e.saltG });

/** Micronutrientes → columnas de FoodCatalog (hierro, calcio, potasio y magnesio en mg; B12 y vitamina D en µg). */
export const microColumns = (m: Micros) => ({ iron100: m.ironMg, calcium100: m.calciumMg, vitB12100: m.vitB12Ug, vitD100: m.vitDUg, potassium100: m.potassiumMg, magnesium100: m.magnesiumMg });
export const microsOf = (f: Pick<FoodCatalog, 'iron100' | 'calcium100' | 'vitB12100' | 'vitD100' | 'potassium100' | 'magnesium100'>): Micros =>
  ({ ironMg: f.iron100, calciumMg: f.calcium100, vitB12Ug: f.vitB12100, vitDUg: f.vitD100, potassiumMg: f.potassium100, magnesiumMg: f.magnesium100 });

/**
 * Open Food Facts da los micronutrientes en GRAMOS por 100 g (hierro 0,0021 = 2,1 mg). Factor a nuestra unidad y tope
 * por 100 g: por encima es un error de unidades de quien subió el producto (o un suplemento), y queda sin dato.
 */
const OFF_MICROS: Record<keyof Micros, { field: string; factor: number; max: number }> = {
  ironMg: { field: 'iron_100g', factor: 1e3, max: 100 },
  calciumMg: { field: 'calcium_100g', factor: 1e3, max: 2500 },
  vitB12Ug: { field: 'vitamin-b12_100g', factor: 1e6, max: 500 },
  vitDUg: { field: 'vitamin-d_100g', factor: 1e6, max: 250 },
  potassiumMg: { field: 'potassium_100g', factor: 1e3, max: 6000 },
  magnesiumMg: { field: 'magnesium_100g', factor: 1e3, max: 1000 },
};

/** Micronutrientes de un producto de Open Food Facts, ya en mg / µg por 100 g. Lo que falta o es imposible, `null`. Pura. */
export function offMicros(nutriments: Record<string, number | string | undefined> | undefined): Micros {
  const out = {} as Micros;
  for (const [key, { field, factor, max }] of Object.entries(OFF_MICROS) as [keyof Micros, (typeof OFF_MICROS)[keyof Micros]][]) {
    const raw = nutriments?.[field];
    const v = raw === undefined || raw === '' ? NaN : Number(raw) * factor;
    out[key] = Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v * 100) / 100 : null;
  }
  return out;
}

/** Palabras vacías que no ayudan a encontrar un alimento. */
const STOP = new Set(['de', 'del', 'la', 'el', 'con', 'al', 'a', 'en', 'y', 'las', 'los']);

/** Palabras útiles de una búsqueda (normalizadas, sin las vacías). La usa también el catálogo de ejercicios. */
export const searchWords = (query: string) => normalizeFoodName(query).split(' ').filter((w) => w.length > 1 && !STOP.has(w));

/**
 * Búsqueda local por palabras: primero los que contienen TODAS, luego los que contienen alguna.
 * Ordena por coincidencias y, a igualdad, por el nombre más corto (el más genérico).
 */
export async function searchLocal(query: string, limit = 6): Promise<FoodDTO[]> {
  const words = searchWords(query);
  if (!words.length) return [];
  const rows = await prisma.foodCatalog.findMany({
    where: { OR: words.map((w) => ({ normalizedName: { contains: w } })) },
    take: 200,
  });
  const score = (f: FoodCatalog) => words.filter((w) => f.normalizedName.includes(w)).length;
  return rows
    // A igualdad de coincidencias, primero lo que ha dado el propio usuario; después el nombre más corto.
    .sort((a, b) => score(b) - score(a) || Number(b.source === 'USER') - Number(a.source === 'USER') || a.normalizedName.length - b.normalizedName.length)
    .slice(0, limit)
    .map(toFoodDTO);
}

interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_es?: string;
  brands?: string;
  nutriments?: Record<string, number | string | undefined>;
  ingredients_text_es?: string;
  ingredients_text?: string;
  allergens_tags?: string[];
  traces_tags?: string[];
  nova_group?: number | string;
  categories_tags?: string[];
}

const OFF_FIELDS = 'code,product_name,product_name_es,brands,nutriments,ingredients_text_es,ingredients_text,allergens_tags,traces_tags,nova_group,categories_tags';

/** Los 14 alérgenos de declaración obligatoria en la UE, como los etiqueta Open Food Facts → español. */
const ALLERGENS: Record<string, string> = {
  gluten: 'gluten', milk: 'leche', eggs: 'huevo', nuts: 'frutos secos', peanuts: 'cacahuetes', soybeans: 'soja', fish: 'pescado',
  crustaceans: 'crustáceos', molluscs: 'moluscos', celery: 'apio', mustard: 'mostaza', 'sesame-seeds': 'sésamo',
  'sulphur-dioxide-and-sulphites': 'sulfitos', lupin: 'altramuces',
};
const allergenNames = (tags: unknown): string[] =>
  Array.isArray(tags) ? [...new Set(tags.map((t) => String(t).replace(/^[a-z]{2}:/, '')).map((t) => ALLERGENS[t] ?? t.replace(/-/g, ' ')).filter(Boolean))].slice(0, 20) : [];

/** Lo que trae la etiqueta de un producto de Open Food Facts además de los macros. Pura: se testea sola. */
export function offLabel(p: OffProduct, per100: Macros) {
  const n = p.nutriments ?? {};
  const nova = Number(p.nova_group);
  return {
    ...extraColumns(cleanExtras(per100, { fiberG: n['fiber_100g'], sugarsG: n['sugars_100g'], satFatG: n['saturated-fat_100g'], saltG: n['salt_100g'] })),
    ingredients: (p.ingredients_text_es || p.ingredients_text || '').replace(/_/g, '').replace(/\s+/g, ' ').trim().slice(0, 1500) || null,
    allergens: allergenNames(p.allergens_tags),
    traces: allergenNames(p.traces_tags),
    novaGroup: Number.isInteger(nova) && nova >= 1 && nova <= 4 ? nova : null,
    ...microColumns(offMicros(n)),
  };
}

/**
 * Graduación (% vol) de un producto de OFF: la declarada (`alcohol_100g`) o, si es una bebida alcohólica y no la trae,
 * la que se deduce de las kcal que los macros no explican, siempre que salga una graduación posible. null = sin alcohol o no se sabe.
 */
export function offAlcoholVol(p: OffProduct, per100: Macros): number | null {
  const n = p.nutriments ?? {};
  const declared = Number(n['alcohol_100g'] ?? n['alcohol']);
  if (Number.isFinite(declared) && declared > 0) return declared;
  if (!p.categories_tags?.includes('en:alcoholic-beverages')) return null;
  const implied = impliedAlcoholVol(per100);
  return implied > 0 && implied <= MAX_ALCOHOL_VOL ? implied : null;
}

/** Macros por 100 g de un producto de OFF, o `null` si faltan o son imposibles. */
export function offMacros(p: OffProduct): Macros | null {
  const n = p.nutriments ?? {};
  const num = (k: string) => Number(n[k]);
  const per100: Macros = { kcal: num('energy-kcal_100g'), proteinG: num('proteins_100g'), carbsG: num('carbohydrates_100g'), fatG: num('fat_100g') };
  if (Object.values(per100).some((v) => !Number.isFinite(v))) return null;
  // Datos de OFF imposibles (p. ej. 118 kcal con macros que suman 498): no entran en el catálogo.
  return isCoherent({ ...per100, alcoholVol: offAlcoholVol(p, per100) }) ? per100 : null;
}

const OFF_HEADERS = { 'User-Agent': 'nutrition-app/0.1 (local)' };

/**
 * Rellena fibra, azúcares, saturadas, sal, ingredientes, alérgenos, NOVA y micronutrientes de los envasados que ya estaban en el
 * catálogo (se importaron cuando solo se guardaban los macros). Solo toca esos campos: los macros no se cambian.
 */
export async function backfillOpenFoodFacts(log: (line: string) => void = () => undefined): Promise<{ updated: number; missing: number }> {
  const rows = await prisma.foodCatalog.findMany({ where: { source: 'OPEN_FOOD_FACTS', barcode: { not: null } } });
  let updated = 0;
  let missing = 0;
  for (const f of rows) {
    try {
      const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(f.barcode!)}?fields=${OFF_FIELDS}`, { headers: OFF_HEADERS, signal: AbortSignal.timeout(10000) });
      const product = res.ok ? ((await res.json()) as { product?: OffProduct }).product : undefined;
      if (!product) {
        missing++;
        log(`·  ${f.name}: no está en Open Food Facts`);
        continue;
      }
      const label = offLabel(product, toFoodDTO(f).per100);
      await prisma.foodCatalog.update({ where: { id: f.id }, data: label });
      updated++;
      log(`✓  ${f.name}: fibra ${label.fiber100 ?? '—'} · azúcares ${label.sugars100 ?? '—'} · sat. ${label.satFat100 ?? '—'} · sal ${label.salt100 ?? '—'} · NOVA ${label.novaGroup ?? '—'} · alérgenos ${label.allergens.join(', ') || '—'}`);
    } catch (e) {
      missing++;
      log(`✗  ${f.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
    await new Promise((r) => setTimeout(r, 700)); // OFF pide no pasar de ~100 peticiones por minuto
  }
  return { updated, missing };
}

/** Busca productos envasados en Open Food Facts y los importa al catálogo (dedupe por código de barras y nombre). */
export async function searchOpenFoodFacts(query: string, limit = 3): Promise<FoodDTO[]> {
  const url =
    'https://world.openfoodfacts.org/cgi/search.pl?json=1&search_simple=1&action=process&page_size=8' +
    `&fields=${OFF_FIELDS}&lc=es&search_terms=` + encodeURIComponent(query);
  let products: OffProduct[] = [];
  try {
    const res = await fetch(url, { headers: OFF_HEADERS, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    products = ((await res.json()) as { products?: OffProduct[] }).products ?? [];
  } catch {
    return []; // OFF es un extra: si no responde, se sigue con el catálogo local.
  }
  const out: FoodDTO[] = [];
  for (const p of products) {
    if (out.length >= limit) break;
    const name = (p.product_name_es || p.product_name || '').trim();
    const per100 = offMacros(p);
    if (!name || !per100) continue;
    const brand = p.brands?.split(',')[0]?.trim() || null;
    const fullName = brand ? `${name} (${brand})` : name;
    const normalizedName = normalizeFoodName(fullName);
    const existing = await prisma.foodCatalog.findFirst({ where: { OR: [{ normalizedName }, ...(p.code ? [{ barcode: p.code }] : [])] } });
    const food =
      existing ??
      (await prisma.foodCatalog.create({
        data: { name: fullName, normalizedName, brand, barcode: p.code || null, source: 'OPEN_FOOD_FACTS', kcal100: per100.kcal, protein100: per100.proteinG, carbs100: per100.carbsG, fat100: per100.fatG, ...offLabel(p, per100), ...qualityColumns(fullName, per100, offAlcoholVol(p, per100)) },
      }));
    out.push(toFoodDTO(food));
  }
  return out;
}

/** Búsqueda que usan los agentes: catálogo local y, si se pide, también productos envasados. */
export async function searchFoods(query: string, opts: { includePackaged?: boolean } = {}): Promise<FoodDTO[]> {
  const local = await searchLocal(query);
  if (!opts.includePackaged) return local;
  const packaged = await searchOpenFoodFacts(query);
  const seen = new Set(local.map((f) => f.id));
  return [...local, ...packaged.filter((f) => !seen.has(f.id))];
}

/**
 * Alta de un alimento con valores estimados por Claude. Si ya existe ese nombre, NO se pisa: se reutiliza.
 * Una estimación nueva tiene que cuadrar (kcal frente a sus macros): va al catálogo común y se queda fija para todos.
 */
export async function getOrCreateEstimatedFood(tx: Tx, name: string, per100: Macros & { [K in keyof Extras]?: number | null } & { alcoholVol?: number | null }): Promise<FoodCatalog> {
  const normalizedName = normalizeFoodName(name);
  const existing = await tx.foodCatalog.findUnique({ where: { normalizedName } });
  if (existing) return existing;
  if (!isCoherent(per100)) {
    const fromMacros = Math.round(4 * per100.proteinG + 4 * per100.carbsG + 9 * per100.fatG);
    throw new RangeError(`Los valores estimados de "${name.trim()}" no cuadran: ${Math.round(per100.kcal)} kcal por 100 g frente a ~${fromMacros} que salen de sus macros (4·proteína + 4·hidratos + 9·grasa). Revisa los cuatro valores; si es una bebida con alcohol, añade alcoholVol (% vol).`);
  }
  return tx.foodCatalog.create({
    data: { name: name.trim(), normalizedName, source: 'ESTIMATED', kcal100: per100.kcal, protein100: per100.proteinG, carbs100: per100.carbsG, fat100: per100.fatG, ...extraColumns(cleanExtras(per100, per100)), ...qualityColumns(name, per100, per100.alcoholVol) },
  });
}
