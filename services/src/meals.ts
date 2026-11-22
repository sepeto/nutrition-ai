// Comidas: registro, lectura y correcciones. Toda escritura es UNA transacción que además
// deja traza (MealCorrection) y recalcula el agregado del día (DailySummary).
import { prisma, type Tx, type Prisma } from '@nutrition/database';
import { LogMealInputSchema, type LogMealInput, type MealDTO, type MealItemInput } from '@nutrition/shared';
import { getOrCreateEstimatedFood, toFoodDTO } from './catalog';
import { emitChange } from './events';
import { macrosFor, sumMacros } from './nutrition';
import { recomputeDailySummary } from './summaries';
import { localParts } from './time';

export class NotFoundError extends Error {}

const mealInclude = {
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
    totals: sumMacros(items), items,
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
  const input = LogMealInputSchema.parse(raw);
  const id = await prisma.$transaction(async (tx) => {
    if (input.clientRequestId) {
      const dup = await tx.meal.findUnique({ where: { clientRequestId: input.clientRequestId } });
      if (dup) return dup.id;
    }
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    const eatenAt = input.eatenAt ? new Date(input.eatenAt) : new Date();
    const { date, minutes } = localParts(eatenAt, user.timezone);
    const items = [];
    for (const item of input.items) items.push(await buildItem(tx, item));
    const meal = await tx.meal.create({
      data: {
        userId, name: input.name, type: input.type, source: input.source, eatenAt, localDate: date, localMinutes: minutes,
        photoPath: input.photoPath, confidence: input.confidence, clientRequestId: input.clientRequestId,
        items: { create: items },
      },
    });
    await recomputeDailySummary(tx, userId, date);
    return meal.id;
  });
  emitChange('meals');
  return getMeal(userId, id);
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
