// Catálogo de alimentos: búsqueda local, importación desde Open Food Facts y altas estimadas.
import { prisma, type Tx, type FoodCatalog } from '@nutrition/database';
import type { FoodDTO, FoodSourceRef, Macros } from '@nutrition/shared';
import { isCoherent } from './research';

export const normalizeFoodName = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9% ]/g, ' ').replace(/\s+/g, ' ').trim();

export const toFoodDTO = (f: FoodCatalog): FoodDTO => ({
  id: f.id, name: f.name, brand: f.brand, source: f.source,
  per100: { kcal: f.kcal100, proteinG: f.protein100, carbsG: f.carbs100, fatG: f.fat100 },
  ...(Array.isArray(f.sources) ? { sources: (f.sources as unknown as FoodSourceRef[]).map((s) => ({ title: s.title, url: s.url })) } : {}),
});

/** Palabras vacías que no ayudan a encontrar un alimento. */
const STOP = new Set(['de', 'del', 'la', 'el', 'con', 'al', 'a', 'en', 'y', 'las', 'los']);

/**
 * Búsqueda local por palabras: primero los que contienen TODAS, luego los que contienen alguna.
 * Ordena por coincidencias y, a igualdad, por el nombre más corto (el más genérico).
 */
export async function searchLocal(query: string, limit = 6): Promise<FoodDTO[]> {
  const words = normalizeFoodName(query).split(' ').filter((w) => w.length > 1 && !STOP.has(w));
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
}

/** Busca productos envasados en Open Food Facts y los importa al catálogo (dedupe por código de barras y nombre). */
export async function searchOpenFoodFacts(query: string, limit = 3): Promise<FoodDTO[]> {
  const url =
    'https://world.openfoodfacts.org/cgi/search.pl?json=1&search_simple=1&action=process&page_size=8' +
    '&fields=code,product_name,product_name_es,brands,nutriments&lc=es&search_terms=' + encodeURIComponent(query);
  let products: OffProduct[] = [];
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'nutrition-app/0.1 (local)' }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    products = ((await res.json()) as { products?: OffProduct[] }).products ?? [];
  } catch {
    return []; // OFF es un extra: si no responde, se sigue con el catálogo local.
  }
  const out: FoodDTO[] = [];
  for (const p of products) {
    if (out.length >= limit) break;
    const n = p.nutriments ?? {};
    const num = (k: string) => Number(n[k]);
    const name = (p.product_name_es || p.product_name || '').trim();
    const per100: Macros = { kcal: num('energy-kcal_100g'), proteinG: num('proteins_100g'), carbsG: num('carbohydrates_100g'), fatG: num('fat_100g') };
    if (!name || Object.values(per100).some((v) => !Number.isFinite(v))) continue;
    // Datos de OFF imposibles (p. ej. 118 kcal con macros que suman 498): no entran en el catálogo.
    if (!isCoherent(per100)) continue;
    const brand = p.brands?.split(',')[0]?.trim() || null;
    const fullName = brand ? `${name} (${brand})` : name;
    const normalizedName = normalizeFoodName(fullName);
    const existing = await prisma.foodCatalog.findFirst({ where: { OR: [{ normalizedName }, ...(p.code ? [{ barcode: p.code }] : [])] } });
    const food =
      existing ??
      (await prisma.foodCatalog.create({
        data: { name: fullName, normalizedName, brand, barcode: p.code || null, source: 'OPEN_FOOD_FACTS', kcal100: per100.kcal, protein100: per100.proteinG, carbs100: per100.carbsG, fat100: per100.fatG },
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

/** Alta de un alimento con valores estimados por Claude. Si ya existe ese nombre, NO se pisa: se reutiliza. */
export async function getOrCreateEstimatedFood(tx: Tx, name: string, per100: Macros): Promise<FoodCatalog> {
  const normalizedName = normalizeFoodName(name);
  const existing = await tx.foodCatalog.findUnique({ where: { normalizedName } });
  if (existing) return existing;
  return tx.foodCatalog.create({
    data: { name: name.trim(), normalizedName, source: 'ESTIMATED', kcal100: per100.kcal, protein100: per100.proteinG, carbs100: per100.carbsG, fat100: per100.fatG },
  });
}
