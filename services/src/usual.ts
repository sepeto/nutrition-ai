// «Lo de siempre» y ración habitual: lo que una persona repite, sacado de su histórico con cuentas simples (sin LLM
// y sin tabla propia). Comida habitual = mismos alimentos ≥ 2 veces en 60 días; ración habitual = mediana de los
// gramos de un alimento en 90 días, con ≥ 3 registros. Repetir una comida la copia tal cual con `logMeal`.
import { prisma } from '@nutrition/database';
import type { MealDTO, MealType, UsualMealDTO, UsualPortionDTO } from '@nutrition/shared';
import { getMeal, logMeal, mealInclude, toMealDTO } from './meals';
import { mealTypeAt, nutritionDay } from './time';

export const USUAL_MEAL_DAYS = 60;
export const USUAL_MEAL_MIN_TIMES = 2;
export const USUAL_PORTION_DAYS = 90;
export const USUAL_PORTION_MIN_SAMPLES = 3;

const daysAgo = (days: number, now: Date) => new Date(now.getTime() - days * 86400_000);

/** Firma de una comida: sus alimentos, sin repetir y ordenados. Dos comidas con la misma firma son «la misma». */
export const mealSignature = (foodIds: string[]) => [...new Set(foodIds)].sort().join('+');

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export interface MealForGrouping {
  id: string;
  type: MealType;
  eatenAt: Date;
  foodIds: string[];
}
export interface UsualGroup {
  /** La comida más reciente del grupo. */
  mealId: string;
  type: MealType;
  fitsNow: boolean;
  times: number;
  lastEatenAt: Date;
}

/**
 * Agrupa por firma y se queda con las que se repiten. Orden: primero las de la franja horaria de ahora, luego las
 * más frecuentes y, a igualdad, las más recientes.
 */
export function groupUsualMeals(meals: MealForGrouping[], nowType: MealType, limit = 8): UsualGroup[] {
  const groups = new Map<string, MealForGrouping[]>();
  for (const m of meals) {
    if (!m.foodIds.length) continue;
    const key = mealSignature(m.foodIds);
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  const out: UsualGroup[] = [];
  for (const list of groups.values()) {
    if (list.length < USUAL_MEAL_MIN_TIMES) continue;
    const latest = list.reduce((a, b) => (b.eatenAt > a.eatenAt ? b : a));
    const count = (t: MealType) => list.filter((m) => m.type === t).length;
    // Tipo más frecuente; si empatan, el de la más reciente.
    const type = list.reduce((best, m) => (count(m.type) > count(best) ? m.type : best), latest.type);
    out.push({ mealId: latest.id, type, fitsNow: type === nowType, times: list.length, lastEatenAt: latest.eatenAt });
  }
  return out
    .sort((a, b) => Number(b.fitsNow) - Number(a.fitsNow) || b.times - a.times || b.lastEatenAt.getTime() - a.lastEatenAt.getTime())
    .slice(0, limit);
}

/** Comidas habituales del usuario, con nombre, gramos confirmados y totales de la vez más reciente. */
export async function usualMeals(userId: string, opts: { now?: Date; limit?: number } = {}): Promise<UsualMealDTO[]> {
  const now = opts.now ?? new Date();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const rows = await prisma.meal.findMany({
    where: { userId, deletedAt: null, eatenAt: { gte: daysAgo(USUAL_MEAL_DAYS, now), lte: now } },
    select: { id: true, type: true, eatenAt: true, items: { where: { removedAt: null }, select: { foodId: true } } },
  });
  const nowType = mealTypeAt(nutritionDay(now, user.timezone).minutes);
  const groups = groupUsualMeals(rows.map((m) => ({ id: m.id, type: m.type, eatenAt: m.eatenAt, foodIds: m.items.map((i) => i.foodId) })), nowType, opts.limit);
  if (!groups.length) return [];
  const full = await prisma.meal.findMany({ where: { id: { in: groups.map((g) => g.mealId) } }, include: mealInclude });
  const byId = new Map(full.map((m) => [m.id, toMealDTO(m)]));
  return groups.map((g) => {
    const meal = byId.get(g.mealId)!;
    return {
      mealId: meal.id, name: meal.name, type: g.type, fitsNow: g.fitsNow, times: g.times, lastEatenAt: g.lastEatenAt.toISOString(),
      totals: meal.totals, items: meal.items.map((i) => ({ foodId: i.food.id, name: i.food.name, grams: i.grams })),
    };
  });
}

/**
 * Registra AHORA una comida igual a otra del usuario: mismos alimentos y gramos confirmados. Idempotente por
 * `clientRequestId` (uno por toque en la web): `created` dice si esta llamada la creó o ya existía.
 */
export async function repeatMeal(userId: string, mealId: string, clientRequestId: string): Promise<{ meal: MealDTO; created: boolean }> {
  const original = await getMeal(userId, mealId); // NotFoundError si no es suya o está borrada
  const requestId = `repeat:${userId}:${clientRequestId}`; // con el usuario: el id de un cliente no puede chocar con el de otro
  const existing = await prisma.meal.findUnique({ where: { clientRequestId: requestId }, select: { id: true } });
  const meal = await logMeal(userId, {
    name: original.name, source: 'REPEAT', clientRequestId: requestId, // sin tipo: lo pone la hora de ahora
    items: original.items.map((i) => ({ foodId: i.food.id, grams: i.grams })),
  });
  return { meal, created: !existing };
}

/** Ración habitual por alimento: mediana de los gramos confirmados, solo con registros suficientes. */
export async function usualPortions(userId: string, now = new Date()): Promise<UsualPortionDTO[]> {
  const items = await prisma.mealItem.findMany({
    where: { removedAt: null, meal: { userId, deletedAt: null, eatenAt: { gte: daysAgo(USUAL_PORTION_DAYS, now) } } },
    select: { foodId: true, gramsConfirmed: true, food: { select: { name: true } } },
  });
  const byFood = new Map<string, { name: string; grams: number[] }>();
  for (const i of items) {
    const entry = byFood.get(i.foodId) ?? { name: i.food.name, grams: [] };
    entry.grams.push(i.gramsConfirmed);
    byFood.set(i.foodId, entry);
  }
  return [...byFood.entries()]
    .filter(([, f]) => f.grams.length >= USUAL_PORTION_MIN_SAMPLES)
    .map(([foodId, f]) => ({ foodId, name: f.name, grams: Math.round(median(f.grams)), samples: f.grams.length }))
    .sort((a, b) => b.samples - a.samples || a.name.localeCompare(b.name, 'es'));
}
