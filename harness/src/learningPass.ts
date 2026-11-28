// Pasada de aprendizaje: el agente learning-memory estudia las correcciones acumuladas y, si ve un
// patrón, propone reglas. Corre en segundo plano (tras un turno o una corrección desde el dashboard).
// Lo propuesto aparece en el chat como tarjeta para que el usuario lo valide o lo descarte.
import { randomUUID } from 'node:crypto';
import { chat, learning, settings, users } from '@nutrition/services';
import { agentMode } from './config';
import { judgeRuns } from './judges/judge';
import { recordRuns } from './observability/recordRuns';
import { flushTraces, withTrace } from './observability/tracer';
import { loadAgentDefinitions } from './runtime/agentDefs';
import { runAgent } from './runtime/runAgent';
import { createNutritionServer, type ToolContext } from './tools/nutritionServer';

/** Con menos correcciones pendientes no hay patrón posible (la skill exige 3 en la misma dirección). */
const MIN_CORRECTIONS = 3;
let running = false;

export async function maybeRunLearningPass(userId: string, opts: { force?: boolean } = {}): Promise<{ ran: boolean; proposed: number }> {
  if (running || agentMode() === 'mock') return { ran: false, proposed: 0 };
  const pending = await learning.pendingCorrections(userId);
  if (!pending.length || (pending.length < MIN_CORRECTIONS && !opts.force)) return { ran: false, proposed: 0 };

  running = true;
  try {
    const turnId = randomUUID();
    const [config, user] = await Promise.all([settings.getModelConfig(), users.getUser(userId)]);
    const ctx: ToolContext = { userId, isAdmin: user.isAdmin, turnId, timezone: user.timezone, photos: new Map(), artifacts: [], studiedCorrections: [] };
    const { server, toolNames } = createNutritionServer(ctx);
    return await withTrace({ name: 'learning-pass', turnId, userId, input: `${pending.length} correcciones pendientes`, tags: ['aprendizaje'] }, async (trace) => {
    const result = await runAgent({
      label: 'learning-memory', mainAgent: 'learning-memory', model: config.agents['learning-memory'],
      agents: await loadAgentDefinitions(config.agents),
      prompt: 'Estudia las correcciones pendientes del usuario y decide si hay algún patrón que merezca proponerse como regla.',
      mcpServers: { nutrition: server }, builtinTools: ['Skill'], allowedTools: ['Skill', ...toolNames],
      loadProject: true, maxTurns: 8, trace,
    });
    trace.end({ output: result.text });
    const recorded = await recordRuns(turnId, result.stats, trace.traceId, userId);

    // Solo se dan por estudiadas si el agente terminó bien; si falló, se reintentará en la próxima pasada.
    if (result.ok) await learning.markCorrectionsLearned(userId, ctx.studiedCorrections);
    const proposals = ctx.artifacts.filter((a) => a.type === 'learning');
    if (proposals.length) {
      await chat.saveMessage(userId, {
        role: 'ASSISTANT', turnId, artifacts: proposals,
        text: proposals.length === 1 ? 'He visto un patrón en tus últimas correcciones. ¿Quieres que lo tenga en cuenta a partir de ahora?' : 'He visto un par de patrones en tus últimas correcciones. ¿Quieres que los tenga en cuenta a partir de ahora?',
        agents: [{ agent: 'learning-memory', model: config.agents['learning-memory'] }],
      });
    }
    await judgeRuns(recorded, { turnId, trace, config, photos: [], photoDirs: [] });
    await flushTraces();
    return { ran: true, proposed: proposals.length };
    });
  } finally {
    running = false;
  }
}
