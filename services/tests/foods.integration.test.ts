// Mantenimiento del catálogo y gasto, contra el PostgreSQL real.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nutrition/database';
import { foods, meals, runs, summaries, usage } from '../src/index';

let userId: string;
const TAG = `prueba foods ${Date.now()}`;
const DAY = '2026-11-19';

beforeAll(async () => {
  userId = (await prisma.user.create({ data: { name: 'test-foods' } })).id;
});
afterAll(async () => {
  await prisma.user.delete({ where: { id: userId } });
  await prisma.foodCatalog.deleteMany({ where: { normalizedName: { startsWith: TAG } } });
  await prisma.agentRun.deleteMany({ where: { turnId: { startsWith: TAG } } });
  await prisma.$disconnect();
});

describe('catálogo del usuario', () => {
  it('da de alta, corrige recalculando el histórico y fusiona duplicados', async () => {
    const pan = await foods.saveFood({ name: `${TAG} pan`, per100: { kcal: 250, proteinG: 9, carbsG: 48, fatG: 2 } });
    expect(pan).toMatchObject({ created: true, food: { source: 'USER' } });

    const meal = await meals.logMeal(userId, {
      name: 'Tostadas', eatenAt: `${DAY}T09:00:00+01:00`,
      items: [{ foodId: pan.food.id, grams: 80 }, { name: `${TAG} pan duplicado`, grams: 100, estimatedPer100: { kcal: 300, proteinG: 8, carbsG: 55, fatG: 4 } }],
    });
    expect(meal.totals.kcal).toBe(500); // 200 + 300

    // Corregir los valores recalcula la comida ya registrada y el resumen del día.
    const fixed = await foods.saveFood({ foodId: pan.food.id, per100: { kcal: 300, proteinG: 9, carbsG: 58, fatG: 3 } });
    expect(fixed).toMatchObject({ created: false, mealsRecalculated: 1 });
    expect((await summaries.getDay(userId, DAY)).totals.kcal).toBe(540); // 240 + 300

    // Fusionar: el duplicado desaparece y su ingrediente pasa a usar los valores del que se queda.
    const dupId = meal.items[1]!.food.id;
    const merged = await foods.mergeFoods(pan.food.id, dupId);
    expect(merged.mealsRecalculated).toBe(2);
    expect(await prisma.foodCatalog.findUnique({ where: { id: dupId } })).toBeNull();
    const after = await meals.getMeal(userId, meal.id);
    expect(after.items.every((i) => i.food.id === pan.food.id)).toBe(true);
    expect(after.totals.kcal).toBe(540); // 240 + 300 (100 g a 300 kcal)
  });

  it('solo el administrador cambia un alimento ya existente; cualquiera puede dar de alta uno nuevo', async () => {
    const leche = await foods.saveFood({ name: `${TAG} leche`, per100: { kcal: 60, proteinG: 3, carbsG: 5, fatG: 3 } }, { allowUpdate: false });
    expect(leche.created).toBe(true);
    await expect(foods.saveFood({ foodId: leche.food.id, per100: { kcal: 40, proteinG: 3, carbsG: 5, fatG: 1 } }, { allowUpdate: false })).rejects.toThrow(foods.ForbiddenError);
    await expect(foods.saveFood({ name: `${TAG} leche`, per100: { kcal: 40, proteinG: 3, carbsG: 5, fatG: 1 } }, { allowUpdate: false })).rejects.toThrow(foods.ForbiddenError);
  });

  it('rechaza valores imposibles', async () => {
    await expect(foods.saveFood({ name: `${TAG} raro`, per100: { kcal: 1200, proteinG: 1, carbsG: 1, fatG: 1 } })).rejects.toThrow(RangeError);
    await expect(foods.saveFood({ name: `${TAG} raro`, per100: { kcal: 400, proteinG: 60, carbsG: 60, fatG: 1 } })).rejects.toThrow(RangeError);
    await expect(foods.saveFood({ name: `${TAG} sin valores` })).rejects.toThrow(RangeError);
  });
});

describe('gasto', () => {
  it('agrupa por día, modelo, agente y turno', async () => {
    const base = { latencyMs: 1, cacheReadTokens: 0, cacheWriteTokens: 0 };
    await runs.recordRun({ ...base, turnId: `${TAG}-1`, agent: 'orchestrator', model: 'test-model-a', inputTokens: 100, outputTokens: 10, costUsd: 0.5 });
    await runs.recordRun({ ...base, turnId: `${TAG}-1`, agent: 'food-vision', model: 'test-model-b', inputTokens: 200, outputTokens: 20, costUsd: 1 });
    const u = await usage.getUsage('Europe/Madrid', { days: 3 });
    expect(u.bucket).toBe('day');
    expect(u.series).toHaveLength(3);
    expect(u.byModel.find((m) => m.model === 'test-model-b')).toMatchObject({ costUsd: 1, inputTokens: 200, runs: 1 });
    expect(u.turns.find((t) => t.turnId === `${TAG}-1`)).toMatchObject({ costUsd: 1.5, agents: ['orchestrator', 'food-vision'] });
    expect(u.series.at(-1)!.byModel['test-model-a']!.costUsd).toBe(0.5);

    const today = await usage.getUsage('Europe/Madrid', { from: u.to, to: u.to });
    expect(today.bucket).toBe('hour');
    expect(today.series).toHaveLength(24);
  });
});
