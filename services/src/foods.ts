// Mantenimiento del catálogo por parte del usuario: dar de alta un alimento, corregir sus valores y
// fusionar duplicados. (Buscar e importar está en catalog.ts.)
//
// Regla: corregir el catálogo corrige también el histórico. Las comidas ya registradas con ese alimento
// se recalculan con los valores nuevos, y con ellas los resúmenes de sus días.
import { prisma, type Tx } from '@nutrition/database';
import type { Extras, FoodDTO, Macros } from '@nutrition/shared';
import { extraColumns, normalizeFoodName, toFoodDTO } from './catalog';
import { emitChange } from './events';
import { qualityColumns } from './foodTags';
import { NotFoundError } from './meals';

/** El usuario no tiene permiso para esta operación (el catálogo común es del administrador). */
export class ForbiddenError extends Error {}
import { cleanExtras, macrosFor } from './nutrition';
import { recomputeDailySummary } from './summaries';

function check(per100: Macros): void {
  const { kcal, proteinG, carbsG, fatG } = per100;
  if ([kcal, proteinG, carbsG, fatG].some((v) => !Number.isFinite(v) || v < 0)) throw new RangeError('Los valores por 100 g no pueden ser negativos');
  if (kcal > 900) throw new RangeError('Ningún alimento supera las 900 kcal por 100 g');
  if (proteinG + carbsG + fatG > 100.5) throw new RangeError('Proteína + hidratos + grasa no pueden sumar más de 100 g por cada 100 g');
}

/** Recalcula los ingredientes registrados con este alimento y los resúmenes de los días afectados. */
export async function recalcItemsOf(tx: Tx, foodId: string, per100: Macros): Promise<number> {
  const items = await tx.mealItem.findMany({ where: { foodId }, include: { meal: { select: { userId: true, localDate: true } } } });
  const days = new Map<string, { userId: string; localDate: string }>();
  for (const item of items) {
    await tx.mealItem.update({ where: { id: item.id }, data: macrosFor(per100, item.gramsConfirmed) });
    days.set(`${item.meal.userId}|${item.meal.localDate}`, item.meal);
  }
  for (const d of days.values()) await recomputeDailySummary(tx, d.userId, d.localDate);
  return items.length;
}

export interface SaveFoodInput {
  /** Si viene, se corrige ese alimento. Si no, se crea (o se corrige el que ya tenga ese nombre). */
  foodId?: string;
  name?: string;
  brand?: string;
  /** Los macros son obligatorios; fibra, azúcares, saturadas y sal van si el usuario los da (etiqueta). */
  per100?: Macros & { [K in keyof Extras]?: number | null };
}

/** Alta o corrección de un alimento con datos del usuario. Queda marcado como USER. */
export async function saveFood(input: SaveFoodInput, opts: { allowUpdate?: boolean } = {}): Promise<{ food: FoodDTO; created: boolean; mealsRecalculated: number }> {
  if (input.per100) check(input.per100);
  const result = await prisma.$transaction(async (tx) => {
    const existing = input.foodId
      ? await tx.foodCatalog.findUnique({ where: { id: input.foodId } })
      : input.name
        ? await tx.foodCatalog.findUnique({ where: { normalizedName: normalizeFoodName(input.name) } })
        : null;
    if (input.foodId && !existing) throw new NotFoundError('Ese alimento no existe en el catálogo');
    // El catálogo es común: corregir uno existente recalcula comidas de todos. Solo el administrador.
    if (existing && opts.allowUpdate === false) {
      throw new ForbiddenError(`"${existing.name}" ya está en el catálogo común y solo el administrador puede cambiarlo. Para este usuario, crea uno nuevo con un nombre distinto (por ejemplo con la marca) y úsalo con replace_item.`);
    }

    if (!existing) {
      if (!input.name?.trim() || !input.per100) throw new RangeError('Para dar de alta un alimento hacen falta nombre y valores por 100 g');
      const p = input.per100;
      const food = await tx.foodCatalog.create({
        data: { name: input.name.trim(), normalizedName: normalizeFoodName(input.name), brand: input.brand ?? null, source: 'USER', kcal100: p.kcal, protein100: p.proteinG, carbs100: p.carbsG, fat100: p.fatG, ...extraColumns(cleanExtras(p, p)), ...qualityColumns(input.name, p) },
      });
      return { food, created: true, mealsRecalculated: 0 };
    }

    const rename = input.foodId && input.name?.trim() ? input.name.trim() : null;
    if (rename) {
      const clash = await tx.foodCatalog.findUnique({ where: { normalizedName: normalizeFoodName(rename) } });
      if (clash && clash.id !== existing.id) throw new RangeError(`Ya existe otro alimento llamado "${clash.name}". Si son el mismo, fusiónalos.`);
    }
    const p = input.per100;
    const food = await tx.foodCatalog.update({
      where: { id: existing.id },
      data: {
        source: 'USER',
        ...(rename ? { name: rename, normalizedName: normalizeFoodName(rename) } : {}),
        ...(input.brand !== undefined ? { brand: input.brand } : {}),
        ...(p ? { kcal100: p.kcal, protein100: p.proteinG, carbs100: p.carbsG, fat100: p.fatG } : {}),
        // Al corregir solo se pisan los extras que vienen: los que ya había y no se mencionan se conservan
        // (salvo que dejen de ser posibles con los macros nuevos, p. ej. más azúcares que hidratos).
        ...(p ? extraColumns(cleanExtras(p, { ...toFoodDTO(existing).extra100, ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== null)) })) : {}),
      },
    });
    const mealsRecalculated = p ? await recalcItemsOf(tx, food.id, p) : 0;
    return { food, created: false, mealsRecalculated };
  });
  emitChange('meals');
  return { ...result, food: toFoodDTO(result.food) };
}

/** Fusiona un duplicado: todo lo registrado con `removeId` pasa a `keepId` (con sus valores) y `removeId` desaparece. */
export async function mergeFoods(keepId: string, removeId: string): Promise<{ food: FoodDTO; removedName: string; mealsRecalculated: number }> {
  if (keepId === removeId) throw new RangeError('No se puede fusionar un alimento consigo mismo');
  const result = await prisma.$transaction(async (tx) => {
    const [keep, remove] = await Promise.all([tx.foodCatalog.findUnique({ where: { id: keepId } }), tx.foodCatalog.findUnique({ where: { id: removeId } })]);
    if (!keep || !remove) throw new NotFoundError('Alguno de los dos alimentos no existe en el catálogo');
    await tx.mealItem.updateMany({ where: { foodId: removeId }, data: { foodId: keepId } });
    const mealsRecalculated = await recalcItemsOf(tx, keepId, toFoodDTO(keep).per100);
    await tx.foodCatalog.delete({ where: { id: removeId } });
    return { food: keep, removedName: remove.name, mealsRecalculated };
  });
  emitChange('meals');
  return { ...result, food: toFoodDTO(result.food) };
}

/** Alimentos que no vienen del catálogo base: los añadidos por el uso. Sirve para revisarlos y detectar duplicados. */
export async function listAddedFoods(): Promise<(FoodDTO & { timesUsed: number })[]> {
  const rows = await prisma.foodCatalog.findMany({ where: { source: { not: 'CATALOG' } }, orderBy: { normalizedName: 'asc' }, include: { _count: { select: { items: true } } } });
  return rows.map((f) => ({ ...toFoodDTO(f), timesUsed: f._count.items }));
}
