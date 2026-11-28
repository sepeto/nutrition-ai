// Agregados: resumen diario (persistido) y vistas de día / rango que consume el dashboard y el coach.
import { prisma, type Tx } from '@nutrition/database';
import type { DayDTO, DaySummaryDTO, Macros } from '@nutrition/shared';
import { adjustedGoal } from './exercise';
import { listMeals } from './meals';
import { buildTimeline, extraReferences, extrasFor, sumMacros } from './nutrition';
import { computeEnergy, getProfile } from './profile';
import { addDays } from './time';
import { getGoal } from './users';
import { dayExercise } from './workouts';

/** Recalcula el agregado de un día desde sus comidas vivas. Se llama dentro de la transacción que las modifica. */
export async function recomputeDailySummary(tx: Tx, userId: string, localDate: string): Promise<void> {
  const items = await tx.mealItem.findMany({ where: { removedAt: null, meal: { userId, localDate, deletedAt: null } } });
  const mealCount = await tx.meal.count({ where: { userId, localDate, deletedAt: null } });
  const t = sumMacros(items);
  await tx.dailySummary.upsert({
    where: { userId_localDate: { userId, localDate } },
    update: { ...t, mealCount },
    create: { userId, localDate, ...t, mealCount },
  });
}

export async function getDay(userId: string, date: string): Promise<DayDTO> {
  const [meals, goal, exercise, card] = await Promise.all([listMeals(userId, date), getGoal(userId), dayExercise(userId, date), getProfile(userId)]);
  const items = meals.flatMap((m) => m.items.map((i) => ({ grams: i.grams, kcal: i.kcal, extra100: i.food.extra100 })));
  const totals = sumMacros(meals.map((m) => m.totals));
  return {
    date, goal, totals, extras: extrasFor(items), extraRefs: extraReferences(goal), meals, timeline: buildTimeline(meals),
    // Ejercicio: `goal` sigue siendo el objetivo base; el del día (kcal + mitad del ejercicio) va en `goalAdjusted`.
    exercise, goalAdjusted: adjustedGoal(goal, exercise.kcal), energy: computeEnergy(card, totals.kcal, exercise.kcal),
  };
}

/** Resúmenes de `days` días terminando en `endDate` (incluido). Los días sin comidas salen a cero. */
export async function getRange(userId: string, endDate: string, days: number): Promise<DaySummaryDTO[]> {
  const from = addDays(endDate, -(days - 1));
  const rows = await prisma.dailySummary.findMany({ where: { userId, localDate: { gte: from, lte: endDate } } });
  const byDate = new Map(rows.map((r) => [r.localDate, r]));
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(from, i);
    const r = byDate.get(date);
    return { date, kcal: r?.kcal ?? 0, proteinG: r?.proteinG ?? 0, carbsG: r?.carbsG ?? 0, fatG: r?.fatG ?? 0, mealCount: r?.mealCount ?? 0 };
  });
}

/** Media de los días CON comidas de un rango: lo que el coach llama "tu media semanal". */
export function averageOf(days: DaySummaryDTO[]): Macros & { daysWithData: number } {
  const withData = days.filter((d) => d.mealCount > 0);
  const n = withData.length || 1;
  const s = sumMacros(withData);
  return { kcal: Math.round(s.kcal / n), proteinG: Math.round(s.proteinG / n), carbsG: Math.round(s.carbsG / n), fatG: Math.round(s.fatG / n), daysWithData: withData.length };
}
