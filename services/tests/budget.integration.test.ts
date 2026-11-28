// Tope de gasto por persona y día, contra el PostgreSQL real: suma solo lo del usuario y lo de hoy.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nutrition/database';
import { runs, usage } from '../src/index';

let userId: string;
let otherId: string;
const TAG = `prueba tope ${Date.now()}`;
const run = (who: string, costUsd: number, n: number) =>
  runs.recordRun({ turnId: `${TAG}-${n}`, userId: who, agent: 'orchestrator', model: 'test-model', inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd, latencyMs: 1 });

beforeAll(async () => {
  userId = (await prisma.user.create({ data: { name: 'test-tope' } })).id;
  otherId = (await prisma.user.create({ data: { name: 'test-tope-otro' } })).id;
});
afterAll(async () => {
  await prisma.agentRun.deleteMany({ where: { turnId: { startsWith: TAG } } });
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
  await prisma.$disconnect();
});

describe('tope de gasto díario', () => {
  it('avisa a la mitad, bloquea al llegar y no mezcla usuarios ni días', async () => {
    expect(await usage.budgetStatus(userId, 'Europe/Madrid', 0.5)).toMatchObject({ spentUsd: 0, blocked: false, saving: false });

    await run(userId, 0.3, 1);
    await run(otherId, 5, 2); // el gasto de otra persona no cuenta
    const ayer = await run(userId, 5, 3); // ni lo de hace dos días
    await prisma.agentRun.update({ where: { id: ayer }, data: { createdAt: new Date(Date.now() - 48 * 3600_000) } });
    const mid = await usage.budgetStatus(userId, 'Europe/Madrid', 0.5);
    expect(mid.spentUsd).toBeCloseTo(0.3);
    expect(mid).toMatchObject({ blocked: false, saving: true });

    await run(userId, 0.25, 4);
    expect(await usage.budgetStatus(userId, 'Europe/Madrid', 0.5)).toMatchObject({ blocked: true, saving: true });
    // Con el tope a 0 queda desactivado.
    expect(await usage.budgetStatus(userId, 'Europe/Madrid', 0)).toMatchObject({ blocked: false, saving: false });
  });

  it('el tope sale de DAILY_BUDGET_USD y por defecto es 1 $', () => {
    expect(usage.dailyBudgetUsd({})).toBe(1);
    expect(usage.dailyBudgetUsd({ DAILY_BUDGET_USD: '2' })).toBe(2);
    expect(usage.dailyBudgetUsd({ DAILY_BUDGET_USD: 'mucho' })).toBe(1);
  });
});
