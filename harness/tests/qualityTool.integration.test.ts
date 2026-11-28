// `get_history` lleva la calidad de la semana (`week_quality`) para el coach: se llama a la herramienta directamente
// (sin modelo) contra el PostgreSQL real. Crea su usuario y lo borra.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nutrition/database';
import { catalog, meals } from '@nutrition/services';
import { createNutritionServer, type ToolContext } from '../src/tools/nutritionServer';

let userId: string;
let run: (name: string, args?: Record<string, unknown>) => Promise<any>;

beforeAll(async () => {
  userId = (await prisma.user.create({ data: { name: 'test-herramienta-calidad' } })).id;
  const ctx: ToolContext = { userId, isAdmin: false, turnId: `turno-test-${userId}`, timezone: 'Europe/Madrid', photos: new Map(), artifacts: [], studiedCorrections: [] };
  const { tools } = createNutritionServer(ctx);
  run = async (name, args = {}) => {
    const t = tools.find((x) => x.name === name)!;
    const res = await (t.handler as (a: unknown, extra: unknown) => Promise<{ content: { text: string }[] }>)(args, {});
    return JSON.parse(res.content[0]!.text);
  };
});
afterAll(async () => {
  await prisma.user.delete({ where: { id: userId } });
  await prisma.$disconnect();
});

describe('get_history', () => {
  it('incluye la calidad de la semana, con cobertura y «at_least» solo cuando la cifra es un mínimo', async () => {
    const id = async (name: string) => (await catalog.searchLocal(name))[0]!.id;
    await meals.logMeal(userId, { name: 'Lentejas con galletas', items: [{ foodId: await id('lentejas cocidas'), grams: 300 }, { foodId: await id('galletas maria'), grams: 100 }] });
    const h = await run('get_history', { days: 7 });
    expect(h.average.daysWithData).toBe(1);
    const q = h.week_quality;
    expect(q).toMatchObject({ days_with_data: 1, plants: { count: 1, target: 30, names: ['lenteja'], coverage: 1 }, legume_meals: { value: 1, coverage: 1 } });
    expect(q.plants.at_least).toBeUndefined();
    expect(q.ultra_processed_pct_kcal).toEqual({ value: 56, coverage: 1 }); // 436 de 784 kcal son de las galletas (NOVA 4)
    // Las galletas no tienen micronutrientes de tabla: el hierro es un mínimo.
    expect(q.micros[0]).toEqual({ nutrient: 'Hierro', daily_avg: 9.9, unit: 'mg', reference: 14, pct: 71, coverage: 0.44, at_least: true });
  });
});
