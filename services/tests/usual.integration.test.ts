// «Lo de siempre» y ración habitual: la agrupación y la mediana en puro, y contra el PostgreSQL real las comidas
// habituales, repetir (idempotente, sin cruzar usuarios) y el mínimo de 3 registros. Crea sus usuarios y los borra.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nutrition/database';
import { catalog, meals, NotFoundError, usual } from '../src/index';

describe('agrupación (puro)', () => {
  const at = (daysAgo: number) => new Date(Date.UTC(2026, 10, 28, 12) - daysAgo * 86400_000);
  const meal = (id: string, foodIds: string[], daysAgo: number, type: 'BREAKFAST' | 'LUNCH' | 'SNACK' | 'DINNER' = 'LUNCH') => ({ id, foodIds, eatenAt: at(daysAgo), type });

  it('la firma no depende del orden ni de repetir un alimento', () => {
    expect(usual.mealSignature(['b', 'a', 'b'])).toBe(usual.mealSignature(['a', 'b']));
    expect(usual.mealSignature(['a'])).not.toBe(usual.mealSignature(['a', 'b']));
  });

  it('es habitual lo que aparece 2 veces o más; se copia la más reciente y manda el tipo más frecuente', () => {
    const groups = usual.groupUsualMeals([
      meal('cafe-1', ['leche', 'cafe'], 5, 'BREAKFAST'), meal('cafe-2', ['cafe', 'leche'], 3, 'BREAKFAST'), meal('cafe-3', ['cafe', 'leche'], 1, 'SNACK'),
      meal('suelta', ['pizza'], 1),
      meal('sin-items', [], 1), meal('sin-items-2', [], 2),
    ], 'DINNER');
    expect(groups).toEqual([{ mealId: 'cafe-3', type: 'BREAKFAST', fitsNow: false, times: 3, lastEatenAt: at(1) }]);
  });

  it('ordena: primero la franja de ahora, luego frecuencia y, a igualdad, la más reciente; con límite', () => {
    const list = [
      meal('a1', ['a'], 9), meal('a2', ['a'], 8), meal('a3', ['a'], 7), // comida, 3 veces
      meal('b1', ['b'], 6, 'DINNER'), meal('b2', ['b'], 5, 'DINNER'), // cena, 2 veces
      meal('c1', ['c'], 4), meal('c2', ['c'], 2), // comida, 2 veces, más reciente que d
      meal('d1', ['d'], 4), meal('d2', ['d'], 3),
    ];
    expect(usual.groupUsualMeals(list, 'DINNER').map((g) => g.mealId)).toEqual(['b2', 'a3', 'c2', 'd2']);
    expect(usual.groupUsualMeals(list, 'LUNCH', 2).map((g) => g.mealId)).toEqual(['a3', 'c2']);
  });

  it('mediana', () => {
    expect(usual.median([220, 150, 200])).toBe(200);
    expect(usual.median([100, 200, 150, 300])).toBe(175);
  });
});

describe('contra la base de datos', () => {
  let userId: string;
  let otherId: string;
  const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();
  const invented = (grams: number) => ({ name: 'Habitual de prueba inventado', grams, estimatedPer100: { kcal: 150, proteinG: 10, carbsG: 10, fatG: 8 } });

  beforeAll(async () => {
    userId = (await prisma.user.create({ data: { name: 'test-usual' } })).id;
    otherId = (await prisma.user.create({ data: { name: 'test-usual-otro' } })).id;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
    await prisma.foodCatalog.deleteMany({ where: { normalizedName: { startsWith: 'habitual de prueba' } } });
    await prisma.$disconnect();
  });

  it('comidas habituales, repetir y raciones', async () => {
    const [rice] = await catalog.searchLocal('arroz blanco');
    const riceId = rice!.id;

    // El mismo plato dos veces (la segunda, corregida de 180 a 150 g), uno suelto y uno borrado.
    await meals.logMeal(userId, { name: 'Arroz de antes', eatenAt: daysAgo(3), items: [{ foodId: riceId, grams: 200 }] });
    const latest = await meals.logMeal(userId, { name: 'Arroz solo', eatenAt: daysAgo(1), items: [{ foodId: riceId, grams: 180 }] });
    await meals.updateItemGrams(userId, latest.items[0]!.id, 150, 'DASHBOARD');
    const deleted = await meals.logMeal(userId, { name: 'Arroz borrado', eatenAt: daysAgo(2), items: [{ foodId: riceId, grams: 999 }] });
    await meals.deleteMeal(userId, deleted.id, 'DASHBOARD');
    // Otro plato repetido, pero hace más de 60 días: ya no es habitual (sí cuenta para la ración, que mira 90).
    await meals.logMeal(userId, { name: 'Viejo', eatenAt: daysAgo(70), items: [invented(50)] });
    await meals.logMeal(userId, { name: 'Viejo', eatenAt: daysAgo(69), items: [invented(70)] });

    const list = await usual.usualMeals(userId);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ mealId: latest.id, name: 'Arroz solo', times: 2, items: [{ foodId: riceId, grams: 150 }] });
    expect(list[0]!.totals.kcal).toBe(195); // 150 g de arroz a 130 kcal/100 g: lo calcula nutrition.ts
    expect(await usual.usualMeals(otherId)).toEqual([]);

    // Con 2 registros de un alimento todavía no hay ración habitual; el borrado no cuenta.
    expect((await usual.usualPortions(userId)).map((p) => p.foodId)).toEqual([]);

    // Repetir: comida nueva, ahora, con los gramos confirmados. El mismo id de cliente no la duplica.
    const first = await usual.repeatMeal(userId, latest.id, 'toque-0001');
    expect(first.created).toBe(true);
    expect(first.meal.id).not.toBe(latest.id);
    expect(first.meal).toMatchObject({ name: 'Arroz solo', source: 'REPEAT', photoUrl: null, items: [{ gramsEstimated: 150, grams: 150, kcal: 195 }] });
    expect(Date.now() - new Date(first.meal.eatenAt).getTime()).toBeLessThan(60_000);
    const again = await usual.repeatMeal(userId, latest.id, 'toque-0001');
    expect(again).toMatchObject({ created: false, meal: { id: first.meal.id } });
    expect(await prisma.meal.count({ where: { userId, source: 'REPEAT' } })).toBe(1);
    // Otro usuario no puede repetir una comida ajena, ni aunque mande el mismo id de cliente.
    await expect(usual.repeatMeal(otherId, latest.id, 'toque-0001')).rejects.toBeInstanceOf(NotFoundError);
    expect(await prisma.meal.count({ where: { userId: otherId } })).toBe(0);
    expect((await usual.usualMeals(userId))[0]).toMatchObject({ mealId: first.meal.id, times: 3 });

    // Raciones: arroz 200, 150 y 150 → mediana 150 con 3 registros. El inventado tiene 2: fuera.
    expect(await usual.usualPortions(userId)).toEqual([{ foodId: riceId, name: rice!.name, grams: 150, samples: 3 }]);
    // Con el tercero entra, y la mediana ignora el valor extremo.
    await meals.logMeal(userId, { name: 'Suelto', eatenAt: daysAgo(4), items: [invented(300)] });
    const portions = await usual.usualPortions(userId);
    expect(portions.find((p) => p.name === 'Habitual de prueba inventado')).toMatchObject({ grams: 70, samples: 3 });
    expect(await usual.usualPortions(otherId)).toEqual([]);
  });
});
