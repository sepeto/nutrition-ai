// Copia local de la traza para el «mapa del turno» de Monitor. Envuelve un nodo de traza (de Langfuse o el
// no-op) y, al cerrarse cada nodo, guarda un paso en PostgreSQL (`TraceStep`) con su padre, tiempos, modelo,
// tokens y coste. Así el mapa funciona aunque Langfuse esté apagado. Un fallo al guardar nunca rompe el turno.
import { errMsg, hlog } from '../log';
import { randomUUID } from 'node:crypto';
import { steps, type StepRecord } from '@nutrition/services';
import type { TraceNode } from './tracer';

const text = (v: unknown): string | null => (v === undefined || v === null ? null : typeof v === 'string' ? v : JSON.stringify(v, null, 2));
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Aplica a la fila lo que el harness manda a la traza (salida, nivel, tokens y coste con claves de Langfuse). */
function apply(row: StepRecord, body: Record<string, unknown> | undefined): void {
  if (!body) return;
  if (body.output !== undefined) row.output = text(body.output);
  if (body.level === 'ERROR') row.ok = false;
  const u = body.usageDetails as Record<string, number> | undefined;
  if (u) Object.assign(row, { inputTokens: n(u.input), outputTokens: n(u.output), cacheReadTokens: n(u.cache_read_input_tokens), cacheWriteTokens: n(u.cache_creation_input_tokens) });
  const c = body.costDetails as Record<string, number> | undefined;
  if (c) row.costUsd = n(c.total);
}

function recording(turnId: string, parentId: string | null, kind: string, name: string, inner: TraceNode, init: Record<string, unknown>, model?: string): TraceNode {
  const startedAt = typeof init.startedAt === 'number' ? new Date(init.startedAt) : new Date();
  const row: StepRecord = { id: randomUUID(), turnId, parentId, kind, name, model: model ?? null, input: text(init.input), startedAt, durationMs: 0, ok: true };
  apply(row, init);
  let closed = false;
  return {
    traceId: inner.traceId,
    span: (b) => recording(turnId, row.id, b.kind ?? 'span', b.name, inner.span(b), b, b.metadata?.model as string | undefined),
    generation: (b) => recording(turnId, row.id, 'generation', b.name, inner.generation(b), { output: b.output, usageDetails: b.usage, costDetails: b.cost, startedAt: b.startedAt }, b.model),
    update: (body) => {
      apply(row, body);
      inner.update(body);
    },
    end: (body) => {
      apply(row, body);
      inner.end(body);
      if (closed) return;
      closed = true;
      row.durationMs = (typeof body?.endAt === 'number' ? body.endAt : Date.now()) - row.startedAt.getTime();
      steps.recordStep(row).catch((e) => hlog.warn({ turnId, step: row.name, err: errMsg(e) }, 'mapa del turno: no se pudo guardar un paso'));
    },
  };
}

/** Nodo raíz de un turno que, además de trazar, guarda cada paso en la base de datos. */
export function recordTurnSteps(turnId: string, name: string, root: TraceNode, input: unknown): TraceNode {
  return recording(turnId, null, 'turn', name, root, { input });
}
