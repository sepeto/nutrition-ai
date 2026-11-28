// Comidas: registro, lectura y correcciones. Toda escritura es UNA transacción que además
// deja traza (MealCorrection) y recalcula el agregado del día (DailySummary).
import { prisma, type Tx, type Prisma } from '@nutrition/database';
import { LogMealInputSchema, type LogMealInput, type MealDTO, type MealItemInput } from '@nutrition/shared';
import { getOrCreateEstimatedFood, normalizeFoodName, toFoodDTO } from './catalog';
import { emitChange } from './events';
import { extrasFor, macrosFor, sumMacros } from './nutrition';
import { recomputeDailySummary } from './summaries';
import { mealTypeAt, nutritionDay } from './time';

export class NotFoundError extends Error {}
/** Lo pedido choca con lo que ya hay (la API lo devuelve como 409 por su `statusCode`). */
export class ConflictError extends Error {
  readonly statusCode = 409;
}

/** ¿Es el choque de clave única de Prisma (P2002)? Dos peticiones gemelas a la vez: una crea y la otra choca. */
export const isUniqueViolation = (e: unknown): boolean => typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'P2002';

export const mealInclude = {
  items: { where: { removedAt: null }, include: { food: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }, // el id desempata: los ingredientes de una comida nacen en el mismo instante
  _count: { select: { corrections: true } },
} satisfies Prisma.MealInclude;
type MealRow = Prisma.MealGetPayload<{ include: typeof mealInclude }>;

export function toMealDTO(m: MealRow): MealDTO {
  const items = m.items.map((i) => ({
    id: i.id, food: toFoodDTO(i.food), gramsEstimated: i.gramsEstimated, grams: i.gramsConfirmed, confidence: i.confidence,
    kcal: i.kcal, proteinG: i.proteinG, carbsG: i.carbsG, fatG: i.fatG,
  }));
  return {
    id: m.id, name: m.name, type: m.type, source: m.source, eatenAt: m.eatenAt.toISOString(),
    localDate: m.localDate, localMinutes: m.localMinutes,
    photoUrl: m.photoPath ? `/api/uploads/${m.photoPath}` : null,
    confidence: m.confidence, corrected: m._count.corrections > 0,
    totals: sumMacros(items), extras: extrasFor(items.map((i) => ({ grams: i.grams, kcal: i.kcal, extra100: i.food.extra100 }))), items,
  };
}

/** Resuelve un ingrediente de entrada a (alimento, macros) dentro de la transacción. */
async function buildItem(tx: Tx, input: MealItemInput) {
  const food = input.foodId
    ? await tx.foodCatalog.findUnique({ where: { id: input.foodId } })
    : await getOrCreateEstimatedFood(tx, input.name!, input.estimatedPer100!);
  if (!food) throw new NotFoundError(`No existe el alimento ${input.foodId}`);
  const m = macrosFor(toFoodDTO(food).per100, input.grams);
  return {
    foodId: food.id, gramsEstimated: input.grams, gramsConfirmed: input.grams, confidence: input.confidence ?? null,
    kcal: m.kcal, proteinG: m.proteinG, carbsG: m.carbsG, fatG: m.fatG,
  };
}

/** Registra una comida. Idempotente por clientRequestId: repetir la llamada devuelve la ya creada. */
export async function logMeal(userId: string, raw: LogMealInput): Promise<MealDTO> {
  return (await logMealResult(userId, raw)).meal;
}

/**
 * Como `logMeal`, pero dice además si ESTA llamada creó la comida (`created`). Con varias llamadas gemelas a la vez
 * solo una crea: las demás chocan con la clave única de `clientRequestId` y devuelven la ya creada (`created: false`).
 */
export async function logMealResult(userId: string, raw: LogMealInput): Promise<{ meal: MealDTO; created: boolean }> {
  const input = LogMealInputSchema.parse(raw);
  try {
    const r = await createMeal(userId, input);
    if (r.created) emitChange('meals');
    return { meal: await getMeal(userId, r.id), created: r.created };
  } catch (e) {
    if (!input.clientRequestId || !isUniqueViolation(e)) throw e;
    const dup = await prisma.meal.findUnique({ where: { clientRequestId: input.clientRequestId }, select: { id: true } });
    if (!dup) throw e; // el choque era de otra cosa
    return { meal: await getMeal(userId, dup.id), created: false };
  }
}

async function createMeal(userId: string, input: ReturnType<typeof LogMealInputSchema.parse>): Promise<{ id: string; created: boolean }> {
  return prisma.$transaction(async (tx) => {
    if (input.clientRequestId) {
      const dup = await tx.meal.findUnique({ where: { clientRequestId: input.clientRequestId } });
      if (dup) return { id: dup.id, created: false };
    }
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    const eatenAt = input.eatenAt ? new Date(input.eatenAt) : new Date();
    const { date, minutes } = nutritionDay(eatenAt, user.timezone);
    const type = input.type === 'OTHER' ? mealTypeAt(minutes) : input.type;
    const items = [];
    for (const item of input.items) items.push(await buildItem(tx, item));
    const meal = await tx.meal.create({
      data: {
        userId, name: input.name, type, source: input.source, eatenAt, localDate: date, localMinutes: minutes,
        photoPath: input.photoPath, confidence: input.confidence, clientRequestId: input.clientRequestId,
        items: { create: items },
      },
    });
    await recomputeDailySummary(tx, userId, date);
    return { id: meal.id, created: true };
  });
}

export async function getMeal(userId: string, mealId: string): Promise<MealDTO> {
  const m = await prisma.meal.findFirst({ where: { id: mealId, userId, deletedAt: null }, include: mealInclude });
  if (!m) throw new NotFoundError('Comida no encontrada');
  return toMealDTO(m);
}

export async function listMeals(userId: string, date: string): Promise<MealDTO[]> {
  const rows = await prisma.meal.findMany({ where: { userId, localDate: date, deletedAt: null }, include: mealInclude, orderBy: { localMinutes: 'asc' } });
  return rows.map(toMealDTO);
}

type Origin = 'CHAT' | 'DASHBOARD';

/** Patrón común de corrección: comprobar propiedad → cambiar → trazar → recalcular el día. */
async function correct(userId: string, mealId: string, change: (tx: Tx, meal: { id: string; localDate: string }) => Promise<void>): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const meal = await tx.meal.findFirst({ where: { id: mealId, userId, deletedAt: null } });
    if (!meal) throw new NotFoundError('Comida no encontrada');
    await change(tx, meal);
    await recomputeDailySummary(tx, userId, meal.localDate);
  });
  emitChange('meals');
}

async function ownedItem(userId: string, itemId: string) {
  const item = await prisma.mealItem.findFirst({ where: { id: itemId, removedAt: null, meal: { userId, deletedAt: null } }, include: { food: true } });
  if (!item) throw new NotFoundError('Ingrediente no encontrado');
  return item;
}

export async function updateItemGrams(userId: string, itemId: string, grams: number, origin: Origin): Promise<MealDTO> {
  if (!(grams > 0 && grams <= 5000)) throw new RangeError('Los gramos deben estar entre 1 y 5000');
  const item = await ownedItem(userId, itemId);
  await correct(userId, item.mealId, async (tx) => {
    const m = macrosFor(toFoodDTO(item.food).per100, grams);
    await tx.mealItem.update({ where: { id: itemId }, data: { gramsConfirmed: grams, ...m } });
    await tx.mealCorrection.create({
      data: { userId, mealId: item.mealId, mealItemId: itemId, field: 'GRAMS', oldValue: `${item.food.name}: ${item.gramsConfirmed} g`, newValue: `${item.food.name}: ${grams} g`, origin },
    });
  });
  return getMeal(userId, item.mealId);
}

export async function replaceItemFood(userId: string, itemId: string, replacement: MealItemInput, origin: Origin): Promise<MealDTO> {
  const item = await ownedItem(userId, itemId);
  await correct(userId, item.mealId, async (tx) => {
    const next = await buildItem(tx, replacement);
    const food = await tx.foodCatalog.findUniqueOrThrow({ where: { id: next.foodId } });
    await tx.mealItem.update({ where: { id: itemId }, data: { foodId: next.foodId, gramsConfirmed: next.gramsConfirmed, kcal: next.kcal, proteinG: next.proteinG, carbsG: next.carbsG, fatG: next.fatG } });
    await tx.mealCorrection.create({
      data: { userId, mealId: item.mealId, mealItemId: itemId, field: 'FOOD', oldValue: `${item.food.name}: ${item.gramsConfirmed} g`, newValue: `${food.name}: ${next.gramsConfirmed} g`, origin },
    });
  });
  return getMeal(userId, item.mealId);
}

export async function addItem(userId: string, mealId: string, input: MealItemInput, origin: Origin): Promise<MealDTO> {
  await correct(userId, mealId, async (tx) => {
    const data = await buildItem(tx, input);
    const created = await tx.mealItem.create({ data: { mealId, ...data }, include: { food: true } });
    await tx.mealCorrection.create({ data: { userId, mealId, mealItemId: created.id, field: 'ADD_ITEM', newValue: `${created.food.name}: ${input.grams} g`, origin } });
  });
  return getMeal(userId, mealId);
}

export async function removeItem(userId: string, itemId: string, origin: Origin): Promise<MealDTO> {
  const item = await ownedItem(userId, itemId);
  await correct(userId, item.mealId, async (tx) => {
    await tx.mealItem.update({ where: { id: itemId }, data: { removedAt: new Date() } });
    await tx.mealCorrection.create({ data: { userId, mealId: item.mealId, mealItemId: itemId, field: 'REMOVE_ITEM', oldValue: `${item.food.name}: ${item.gramsConfirmed} g`, origin } });
  });
  return getMeal(userId, item.mealId);
}

/** Borrado lógico: la comida deja de contar pero queda en el histórico de correcciones. */
export async function deleteMeal(userId: string, mealId: string, origin: Origin): Promise<void> {
  await correct(userId, mealId, async (tx, meal) => {
    await tx.meal.update({ where: { id: meal.id }, data: { deletedAt: new Date() } });
    await tx.mealCorrection.create({ data: { userId, mealId, field: 'DELETE_MEAL', origin } });
  });
}

/** Comidas del usuario con el mismo nombre (normalizado) registradas en las últimas `hours` horas: posibles duplicados. */
export async function findRecentSameName(userId: string, name: string, hours = 3): Promise<MealDTO[]> {
  const since = new Date(Date.now() - hours * 3600_000);
  const rows = await prisma.meal.findMany({ where: { userId, deletedAt: null, createdAt: { gte: since } }, include: mealInclude, orderBy: { createdAt: 'desc' } });
  const target = normalizeFoodName(name);
  return rows.filter((m) => normalizeFoodName(m.name) === target).map(toMealDTO);
}

/** Distancia de edición (para ids mal copiados por el modelo: una letra de más o de menos). */
export function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]!;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length]!;
}

/** El candidato más cercano a ≤2 ediciones, si es único; con coincidencia exacta, empate o ninguno, devuelve el id tal cual. */
export function closestId(id: string, candidates: string[]): string {
  if (candidates.includes(id)) return id;
  const near = candidates.map((c) => ({ c, d: Math.abs(c.length - id.length) <= 2 ? editDistance(c, id) : 99 })).filter((x) => x.d <= 2);
  const best = Math.min(...near.map((x) => x.d));
  const winners = near.filter((x) => x.d === best);
  return winners.length === 1 ? winners[0]!.c : id;
}

/**
 * Repara ids de comida o de ingrediente mal copiados por el agente, buscando entre los del usuario de los
 * últimos 7 días. Solo corrige si hay un único candidato muy parecido; si no, deja el id tal cual.
 */
export async function resolveIds(userId: string): Promise<{ meal: (id: string) => string; item: (id: string) => string }> {
  const since = new Date(Date.now() - 7 * 86400_000);
  const rows = await prisma.meal.findMany({ where: { userId, deletedAt: null, eatenAt: { gte: since } }, select: { id: true, items: { where: { removedAt: null }, select: { id: true } } } });
  const mealIds = rows.map((m) => m.id);
  const itemIds = rows.flatMap((m) => m.items.map((i) => i.id));
  return { meal: (id) => closestId(id, mealIds), item: (id) => closestId(id, itemIds) };
}
