// Gasto de una ejecución que muere sin `result` del SDK: se apunta lo visto llamada a llamada, no 0 $.
import { describe, expect, it } from 'vitest';
import { estimateCostUsd } from '@nutrition/shared';
import { settleFromCalls, type AgentStats } from '../src/runtime/runAgent';

const stats = (agent: string, model: string): AgentStats => ({
  agent, model, usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }, costUsd: 0, latencyMs: 0, toolCalls: [], input: '', output: '', status: 'OK',
});

describe('gasto sin resultado final', () => {
  it('suma tokens y coste de cada llamada a su agente, a precio de lista', () => {
    const main = stats('orchestrator', 'claude-sonnet-5-5');
    const sub = stats('nutrition-coach', 'claude-haiku-5-5');
    const total = settleFromCalls([
      { owner: main, model: 'claude-sonnet-5-5', usage: { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 10_000, cache_creation_input_tokens: 2000 } },
      { owner: main, model: 'claude-sonnet-5-5', usage: { input_tokens: 500, output_tokens: 100 } },
      { owner: sub, model: 'claude-haiku-5-5', usage: { input_tokens: 1_000_000, output_tokens: null } },
    ]);
    expect(main.usage).toEqual({ inputTokens: 1500, outputTokens: 300, cacheReadTokens: 10_000, cacheWriteTokens: 2000 });
    // 1500×2 + 300×10 + 10 000×0,1 + 2000×2,5 = 12 000 µ$
    expect(main.costUsd).toBeCloseTo(0.012, 6);
    expect(sub.costUsd).toBeCloseTo(0.1, 6);
    expect(total).toBeCloseTo(0.112, 6);
  });

  it('pone precio también a un id de modelo con fecha, y 0 a uno desconocido', () => {
    const u = { inputTokens: 1_000_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
    expect(estimateCostUsd('claude-haiku-5-5-20261001', u)).toBeCloseTo(0.1, 6);
    expect(estimateCostUsd('claude-haiku-5-5', u)).toBeCloseTo(0.1, 6);
    expect(estimateCostUsd('otro-modelo', u)).toBe(0);
  });
});
