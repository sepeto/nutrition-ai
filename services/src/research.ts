// Alimentos investigados en la web: el agente food-research trae varias fuentes y AQUÍ se decide qué se
// guarda. Los números los calcula el código (regla 2): se descartan las fuentes incoherentes o muy
// alejadas de las demás y se hace la media de las que quedan. Va al catálogo común (decisión 26-11-2026).
import { prisma, type Prisma } from '@nutrition/database';
import { EXTRA_KEYS, type Extras, type FoodDTO, type Macros } from '@nutrition/shared';
import { extraColumns, normalizeFoodName, toFoodDTO } from './catalog';
import { cleanExtras } from './nutrition';
import { emitChange } from './events';
import { qualityColumns } from './foodTags';
import { recalcItemsOf } from './foods';

export interface ResearchSource {
  title: string;
  url: string;
  /** Además de los macros, la fuente puede dar fibra, azúcares, saturadas y sal. */
  per100: Macros & { [K in keyof Extras]?: number | null } & { alcoholVol?: number | null };
}

export interface SourceVerdict {
  url: string;
  used: boolean;
  reason?: string;
}

/** Mínimo de fuentes válidas para dar un valor por bueno. */
export const MIN_SOURCES = 2;
/** Una fuente se descarta si sus kcal se alejan más de esto de la mediana de todas. */
const MAX_DEVIATION = 0.4;

/** Graduación máxima que se admite (% vol). Por encima es un dato erróneo, no una bebida. */
export const MAX_ALCOHOL_VOL = 80;
/** Gramos de alcohol por 100 g a partir de la graduación (% vol): el etanol pesa 0,789 g/ml. */
export const alcoholGrams = (vol: number | null | undefined): number =>
  typeof vol === 'number' && Number.isFinite(vol) && vol > 0 ? Math.min(vol, MAX_ALCOHOL_VOL) * 0.789 : 0;

/**
 * kcal declaradas frente a 4P+4C+9G (+7 por gramo de alcohol). Holgura para fibra, polioles y redondeos de etiqueta.
 * Sin `alcoholVol`, cerveza, vino y licores no cuadran nunca: casi todas sus kcal vienen del alcohol.
 */
export function isCoherent(p: Macros & { alcoholVol?: number | null }): boolean {
  const { kcal, proteinG, carbsG, fatG } = p;
  if ([kcal, proteinG, carbsG, fatG].some((v) => !Number.isFinite(v) || v < 0)) return false;
  if (p.alcoholVol != null && (!Number.isFinite(p.alcoholVol) || p.alcoholVol < 0 || p.alcoholVol > MAX_ALCOHOL_VOL)) return false;
  const alcohol = alcoholGrams(p.alcoholVol);
  if (kcal > 900 || proteinG + carbsG + fatG + alcohol > 100.5) return false;
  const expected = 4 * proteinG + 4 * carbsG + 9 * fatG + 7 * alcohol;
  return Math.abs(kcal - expected) <= Math.max(20, 0.2 * Math.max(kcal, expected));
}

/** Graduación (% vol) que explicaría las kcal que los macros no cubren. Para bebidas alcohólicas sin graduación declarada. */
export function impliedAlcoholVol(p: Macros): number {
  return (p.kcal - (4 * p.proteinG + 4 * p.carbsG + 9 * p.fatG)) / 7 / 0.789;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Filtra fuentes (coherencia, duplicadas, atípicas) y devuelve la media de las válidas. Pura: se testea sola. */
export function averageSources(sources: ResearchSource[]): { per100: Macros | null; extra100: Extras; verdicts: SourceVerdict[] } {
  const seen = new Set<string>();
  const verdicts: SourceVerdict[] = [];
  const valid: ResearchSource[] = [];
  for (const s of sources) {
    let host = '';
    try { host = new URL(s.url).hostname.replace(/^www\./, ''); } catch { /* url rara: se trata abajo */ }
    if (!host) verdicts.push({ url: s.url, used: false, reason: 'enlace no válido' });
    else if (seen.has(host)) verdicts.push({ url: s.url, used: false, reason: 'misma web que otra fuente' });
    else if (!isCoherent(s.per100)) verdicts.push({ url: s.url, used: false, reason: 'las kcal no cuadran con sus macros' });
    else { seen.add(host); valid.push(s); verdicts.push({ url: s.url, used: true }); }
  }
  // Atípicas: con 3 o más, se compara cada una con la mediana de todas (robusta a una sola fuente rara).
  if (valid.length >= 3) {
    const ref = median(valid.map((v) => v.per100.kcal));
    for (const s of [...valid]) {
      if (ref > 0 && Math.abs(s.per100.kcal - ref) / ref > MAX_DEVIATION) {
        valid.splice(valid.indexOf(s), 1);
        const v = verdicts.find((x) => x.url === s.url)!;
        v.used = false;
        v.reason = `muy distinta de las demás (${Math.round(s.per100.kcal)} kcal frente a ~${Math.round(ref)})`;
      }
    }
  }
  const none: Extras = { fiberG: null, sugarsG: null, satFatG: null, saltG: null };
  if (valid.length < MIN_SOURCES) return { per100: null, extra100: none, verdicts };
  const avg = (k: keyof Macros) => round1(valid.reduce((sum, s) => sum + s.per100[k], 0) / valid.length);
  const per100: Macros = { kcal: Math.round(valid.reduce((sum, s) => sum + s.per100.kcal, 0) / valid.length), proteinG: avg('proteinG'), carbsG: avg('carbsG'), fatG: avg('fatG') };
  // Cada extra es la media de las fuentes válidas que lo dan (no todas dan fibra o sal); si ninguna, queda sin dato.
  const raw: Partial<Extras> = {};
  for (const k of EXTRA_KEYS) {
    const given = valid.map((s) => cleanExtras(s.per100, s.per100)[k]).filter((v): v is number => v !== null);
    if (given.length) raw[k] = given.reduce((a, b) => a + b, 0) / given.length;
  }
  return { per100, extra100: cleanExtras(per100, raw), verdicts };
}

/** Graduación media (% vol) de las fuentes que la dan, o null. Vale también para el JSON `sources` ya guardado. */
export function sourcesAlcoholVol(sources: { per100?: { alcoholVol?: number | null } }[]): number | null {
  const given = sources.map((s) => s.per100?.alcoholVol).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
  return given.length ? round1(given.reduce((a, b) => a + b, 0) / given.length) : null;
}

export type SaveResearchedResult =
  | { ok: true; food: FoodDTO; created: boolean; mealsRecalculated: number; verdicts: SourceVerdict[] }
  | { ok: false; reason: string; existing?: FoodDTO; verdicts: SourceVerdict[] };

/**
 * Guarda un alimento investigado. Si ya existe con ese nombre:
 *  - ESTIMATED: se sustituye por el investigado y se recalculan sus comidas.
 *  - Cualquier otro origen: no se pisa (catálogo base, usuario, envasado o ya investigado) y se devuelve.
 */
export async function saveResearchedFood(name: string, sources: ResearchSource[]): Promise<SaveResearchedResult> {
  const { per100, extra100, verdicts } = averageSources(sources);
  const normalizedName = normalizeFoodName(name);
  const existing = await prisma.foodCatalog.findUnique({ where: { normalizedName } });
  if (existing && existing.source !== 'ESTIMATED') {
    return { ok: false, reason: `"${existing.name}" ya está en el catálogo: úsalo.`, existing: toFoodDTO(existing), verdicts };
  }
  if (!per100) {
    return { ok: false, reason: `Hacen falta al menos ${MIN_SOURCES} fuentes válidas y de webs distintas. Busca otra fuente.`, verdicts };
  }
  const used = sources.filter((s) => verdicts.find((v) => v.url === s.url)?.used);
  const data = {
    source: 'RESEARCHED' as const, kcal100: per100.kcal, protein100: per100.proteinG, carbs100: per100.carbsG, fat100: per100.fatG, ...extraColumns(extra100),
    sources: used.map((s) => ({ title: s.title.slice(0, 160), url: s.url, per100: { ...s.per100 } })) as unknown as Prisma.InputJsonValue,
  };
  // Calidad: etiquetas por el nombre y graduación (media de las fuentes que la dan). Si ya existía, sus etiquetas no se pisan.
  const quality = qualityColumns(name, per100, sourcesAlcoholVol(used));
  const result = await prisma.$transaction(async (tx) => {
    if (existing) {
      const food = await tx.foodCatalog.update({ where: { id: existing.id }, data: { ...data, ...(existing.tagsReviewed ? {} : quality), alcoholVol: quality.alcoholVol ?? existing.alcoholVol } });
      return { food, created: false, mealsRecalculated: await recalcItemsOf(tx, food.id, per100) };
    }
    const food = await tx.foodCatalog.create({ data: { name: name.trim(), normalizedName, ...data, ...quality } });
    return { food, created: true, mealsRecalculated: 0 };
  });
  emitChange('meals');
  return { ok: true, food: toFoodDTO(result.food), created: result.created, mealsRecalculated: result.mealsRecalculated, verdicts };
}

/** Alimentos con valores inventados (ESTIMATED), para investigarlos de nuevo con fuentes. */
export async function listEstimatedFoods(): Promise<FoodDTO[]> {
  return (await prisma.foodCatalog.findMany({ where: { source: 'ESTIMATED' }, orderBy: { name: 'asc' } })).map(toFoodDTO);
}
