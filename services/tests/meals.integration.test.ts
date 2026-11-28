// Prueba de integración contra el PostgreSQL real (docker). Crea un usuario propio y lo borra al acabar.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nutrition/database';
import { catalog, learning, meals, summaries } from '../src/index';
import os from 'node:os';
import path from 'node:path';
import { readFile, rm } from 'node:fs/promises';

let userId: string;
const rulesDir = path.join(os.tmpdir(), `nutrition-rules-${Date.now()}`);

beforeAll(async () => {
  const u = await prisma.user.create({ data: { name: 'test-integration' } });
  userId = u.id;
});
afterAll(async () => {
  await prisma.user.delete({ where: { id: userId } });
  await prisma.foodCatalog.deleteMany({ where: { normalizedName: { startsWith: 'plato inventado de prueba' } } });
  await rm(rulesDir, { recursive: true, force: true });
  await prisma.$disconnect();
});

describe('comidas', () => {
  it('registra, agrega y corrige manteniendo la trazabilidad', async () => {
    const [rice] = await catalog.searchLocal('arroz blanco');
    expect(rice?.name).toBe('Arroz blanco cocido');

    const meal = await meals.logMeal(userId, {
      name: 'Comida de prueba', type: 'LUNCH', eatenAt: '2026-11-20T13:00:00+01:00', clientRequestId: `t-${userId}`,
      items: [
        { foodId: rice!.id, grams: 200, confidence: 0.8 },
        { name: 'Plato inventado de prueba', grams: 100, estimatedPer100: { kcal: 150, proteinG: 10, carbsG: 10, fatG: 8 } },
      ],
    });
    expect(meal.localDate).toBe('2026-11-20');
    expect(meal.totals.kcal).toBe(410);
    expect(meal.items[1]!.food.source).toBe('ESTIMATED');

    // Idempotencia: el mismo clientRequestId no crea otra comida.
    const again = await meals.logMeal(userId, { name: 'x', clientRequestId: `t-${userId}`, items: [{ foodId: rice!.id, grams: 1 }] });
    expect(again.id).toBe(meal.id);

    const corrected = await meals.updateItemGrams(userId, meal.items[0]!.id, 150, 'DASHBOARD');
    expect(corrected.items[0]).toMatchObject({ gramsEstimated: 200, grams: 150, kcal: 195 });
    expect(corrected.corrected).toBe(true);

    const day = await summaries.getDay(userId, '2026-11-20');
    expect(day.totals.kcal).toBe(345);
    expect(day.timeline).toHaveLength(1);

    const [summary] = await summaries.getRange(userId, '2026-11-20', 1);
    expect(summary).toMatchObject({ kcal: 345, mealCount: 1 });

    const pending = await learning.pendingCorrections(userId);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ field: 'GRAMS', after: 'Arroz blanco cocido: 150 g' });

    await meals.deleteMeal(userId, meal.id, 'DASHBOARD');
    expect((await summaries.getDay(userId, '2026-11-20')).totals.kcal).toBe(0);
  });

  it('rechaza un ingrediente sin alimento ni valores estimados', async () => {
    await expect(meals.logMeal(userId, { name: 'mal', items: [{ name: 'algo', grams: 10 }] })).rejects.toThrow();
  });

  it('una estimación nueva cuyas kcal no cuadran con sus macros no entra en el catálogo común', async () => {
    const bad = { name: 'Plato inventado de prueba incoherente', grams: 100, estimatedPer100: { kcal: 120, proteinG: 10, carbsG: 10, fatG: 20 } };
    await expect(meals.logMeal(userId, { name: 'mal', items: [bad] })).rejects.toThrow(/no cuadran/);
    expect(await prisma.foodCatalog.findUnique({ where: { normalizedName: 'plato inventado de prueba incoherente' } })).toBeNull();
    // Una bebida con alcohol cuadra si trae su graduación.
    const licor = await meals.logMeal(userId, { name: 'Chupito', eatenAt: '2026-11-20T23:00:00+01:00', items: [{ name: 'Plato inventado de prueba licor', grams: 40, estimatedPer100: { kcal: 265, proteinG: 0, carbsG: 25, fatG: 0, alcoholVol: 30 } }] });
    expect(licor.totals.kcal).toBe(106);
    await meals.deleteMeal(userId, licor.id, 'DASHBOARD');
  });
});

describe('aprendizajes', () => {
  it('solo escribe la regla Markdown cuando el usuario la acepta', async () => {
    const p = await learning.proposeLearning(userId, { scope: 'FOOD', title: 'Bebida de avena por defecto', rule: 'Cuando el usuario diga "leche" sin más, asumir bebida de avena.', evidence: '4 de 5 correcciones', confidence: 0.8 });
    expect(p.status).toBe('PROPOSED');
    const dup = await learning.proposeLearning(userId, { title: 'Bebida de avena por defecto', rule: 'otra redacción de la misma regla', evidence: 'repetida', confidence: 0.5 });
    expect(dup.id).toBe(p.id);

    const accepted = await learning.decideLearning(userId, p.id, true, rulesDir);
    expect(accepted.status).toBe('ACCEPTED');
    const row = await prisma.learningRecord.findUniqueOrThrow({ where: { id: p.id } });
    expect(await readFile(row.rulePath!, 'utf8')).toContain('bebida de avena');

    // Tras perder los ficheros (restauración de una copia), se reescriben desde la base de datos sin pisar los que hay.
    await rm(row.rulePath!);
    const rebuilt = await learning.rebuildLearnedRules(rulesDir);
    expect(rebuilt.written).toContain(path.basename(row.rulePath!));
    expect(await readFile(row.rulePath!, 'utf8')).toContain('bebida de avena');
    expect((await learning.rebuildLearnedRules(rulesDir)).written).toHaveLength(0);
  });

  it('una regla FOOD aceptada por quien no es administrador se queda como personal y no se escribe', async () => {
    const p = await learning.proposeLearning(userId, { scope: 'FOOD', title: 'Ración de lentejas', rule: 'una ración de lentejas son 300 g', evidence: 'prueba de permisos', confidence: 0.6 });
    const decided = await learning.decideLearning(userId, p.id, true, rulesDir, { isAdmin: false });
    expect(decided).toMatchObject({ status: 'ACCEPTED', scope: 'PERSONAL' });
    expect((await prisma.learningRecord.findUniqueOrThrow({ where: { id: p.id } })).rulePath).toBeNull();
  });
});
