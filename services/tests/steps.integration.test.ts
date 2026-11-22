// Mapa del turno: pasos guardados, notas de jueces, paso «resto» y reconstrucción de turnos antiguos.
import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@nutrition/database';
import { runs, steps } from '../src/index';

const TAG = `prueba-mapa-${Date.now()}`;
const T0 = new Date('2026-11-20T10:00:00Z');
const at = (ms: number) => new Date(T0.getTime() + ms);

afterAll(async () => {
  await prisma.traceStep.deleteMany({ where: { turnId: { startsWith: TAG } } });
  await prisma.agentRun.deleteMany({ where: { turnId: { startsWith: TAG } } });
  await prisma.$disconnect();
});

const run = (turnId: string, agent: string, costUsd: number, extra: Partial<runs.RunRecord> = {}) =>
  runs.recordRun({ turnId, agent, model: 'claude-sonnet-5-5', inputTokens: 10, outputTokens: 300, cacheReadTokens: 1000, cacheWriteTokens: 0, costUsd, latencyMs: 4000, ...extra });

describe('mapa del turno', () => {
  it('arma el árbol, cuelga la nota del juez y cuadra cada agente con su coste real', async () => {
    const turnId = `${TAG}-completo`;
    const base = { turnId, durationMs: 1000, ok: true };
    await steps.recordStep({ ...base, id: `${turnId}-t`, parentId: null, kind: 'turn', name: 'chat-turn', input: 'hola', output: 'adiós', startedAt: at(0), durationMs: 9000 });
    await steps.recordStep({ ...base, id: `${turnId}-o`, parentId: `${turnId}-t`, kind: 'agent', name: 'orchestrator', startedAt: at(10), durationMs: 8000 });
    await steps.recordStep({ ...base, id: `${turnId}-g1`, parentId: `${turnId}-o`, kind: 'generation', name: 'llm', model: 'claude-sonnet-5-5', costUsd: 0.01, outputTokens: 100, startedAt: at(20) });
    await steps.recordStep({ ...base, id: `${turnId}-x`, parentId: `${turnId}-o`, kind: 'tool', name: 'get_day', output: '{}', startedAt: at(1100) });
    await steps.recordStep({ ...base, id: `${turnId}-j`, parentId: `${turnId}-t`, kind: 'evaluator', name: 'judge', startedAt: at(9500) });
    const orch = await run(turnId, 'orchestrator', 0.03);
    await run(turnId, 'judge', 0.001);
    await runs.recordVerdict({ agentRunId: orch, judgeModel: 'claude-haiku-5-5', score: 8, rationale: 'bien' });

    const map = await steps.getTurnMap(turnId);
    expect(map).toMatchObject({ source: 'steps', userText: 'hola', reply: 'adiós' });
    expect(map!.costUsd).toBeCloseTo(0.031);
    const byId = new Map(map!.steps.map((s) => [s.id, s]));
    expect(byId.get(`${turnId}-x`)).toMatchObject({ parentId: `${turnId}-o`, startMs: 1100 });
    expect(byId.get(`${turnId}-o`)!.verdict?.score).toBe(8);
    expect(byId.get(`${turnId}-j`)).toMatchObject({ target: 'orchestrator', verdict: { score: 8 } });
    // Lo visible del orquestador (0,01 $) más su «resto» suman lo que costó de verdad (0,03 $).
    const rest = byId.get(`${turnId}-o-rest`)!;
    expect(rest.costUsd).toBeCloseTo(0.02);
    expect(rest.outputTokens).toBe(200);

    const listed = (await steps.listTurns(100)).find((t) => t.turnId === turnId);
    expect(listed).toMatchObject({ hasMap: true, userText: 'hola' });
  });

  it('reconstruye un turno antiguo solo con sus ejecuciones', async () => {
    const turnId = `${TAG}-antiguo`;
    await run(turnId, 'orchestrator', 0.02, { toolCalls: [{ name: 'mcp__nutrition__log_meal', ms: 50, ok: true }] });
    await run(turnId, 'food-vision', 0.05);
    const map = await steps.getTurnMap(turnId);
    expect(map!.source).toBe('runs');
    const names = map!.steps.map((s) => `${s.kind}:${s.name}`);
    expect(names).toEqual(expect.arrayContaining(['turn:turn', 'agent:orchestrator', 'agent:food-vision', 'tool:log_meal']));
    const vision = map!.steps.find((s) => s.name === 'food-vision')!;
    const orchestrator = map!.steps.find((s) => s.name === 'orchestrator')!;
    expect(vision.parentId).toBe(orchestrator.id);
  });
});
