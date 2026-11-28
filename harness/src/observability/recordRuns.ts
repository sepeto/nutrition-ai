// Persiste las estadísticas de un `runAgent` como filas AgentRun (lo que alimenta eficacia y observabilidad).
import { runs } from '@nutrition/services';
import type { AgentStats } from '../runtime/runAgent';

export interface RecordedRun {
  runId: string;
  stats: AgentStats;
}

export async function recordRuns(turnId: string, stats: AgentStats[], traceId?: string, userId?: string): Promise<RecordedRun[]> {
  const out: RecordedRun[] = [];
  for (const s of stats) {
    const runId = await runs.recordRun({
      turnId, userId, agent: s.agent, model: s.model, ...s.usage, costUsd: s.costUsd, latencyMs: s.latencyMs, toolCalls: s.toolCalls,
      status: s.status, error: s.error, inputSummary: s.input, outputSummary: s.output, traceId,
    });
    out.push({ runId, stats: s });
  }
  return out;
}
