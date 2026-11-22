// Mide cuántos tokens ocupa el contexto FIJO de cada agente (prompt de sistema, herramientas, CLAUDE.md,
// reglas, skills, lista de subagentes) antes de recibir ningún mensaje. No llama al modelo: usa
// `getContextUsage()` del SDK (el mismo desglose que `/context` en Claude Code) y cierra la sesión.
//   npm run contexto -w @nutrition/harness            → JSON por agente en stdout
import { readAgentFiles, loadAgentDefinitions } from '../src/runtime/agentDefs';
import { buildOptions } from '../src/runtime/runAgent';
import { createNutritionServer } from '../src/tools/nutritionServer';
import { query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { settings } from '@nutrition/services';
import type { TraceNode } from '../src/observability/tracer';

const config = await settings.getModelConfig();
const files = await readAgentFiles();
const out: Record<string, unknown> = {};

for (const a of files) {
  const { server, toolNames } = createNutritionServer({ userId: 'medicion', turnId: 'medicion', timezone: 'Europe/Madrid', photos: new Map(), artifacts: [], studiedCorrections: [] });
  const isOrchestrator = a.name === 'orchestrator';
  const builtin = a.tools.filter((t) => !t.startsWith('mcp__'));
  const options = buildOptions({
    label: a.name, mainAgent: a.name, model: config.agents[a.name as keyof typeof config.agents] ?? 'claude-haiku-5-5', prompt: '',
    agents: isOrchestrator ? await loadAgentDefinitions(config.agents) : undefined,
    mcpServers: { nutrition: server },
    builtinTools: isOrchestrator ? ['Read', 'Agent', 'Skill'] : builtin,
    allowedTools: isOrchestrator ? ['Read', 'Agent', 'Skill', ...toolNames] : a.tools,
    loadProject: true, trace: {} as TraceNode,
  });
  // Un prompt que nunca envía nada: la sesión arranca, se mide y se cierra sin llamar al modelo.
  let release!: () => void;
  const never = new Promise<void>((r) => (release = r));
  async function* idle(): AsyncGenerator<SDKUserMessage> {
    await never;
  }
  const q = query({ prompt: idle(), options });
  try {
    out[a.name] = await q.getContextUsage({ detail: 'full' });
  } finally {
    release();
    q.close();
  }
}
console.log(JSON.stringify(out, null, 2));
process.exit(0);
