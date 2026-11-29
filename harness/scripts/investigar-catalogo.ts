// Rellena el catálogo con alimentos investigados en la web (food-research, gasta API: ~0,01 $ por alimento).
// Por defecto investiga los huecos del catálogo base vistos en producción y los alimentos ESTIMATED (valores
// inventados sin fuente), que al pasar a RESEARCHED recalculan sus comidas. Uso:
//   npm run catalogo:investigar                       → huecos + ESTIMATED
//   npm run catalogo:investigar -- "Pimiento verde crudo" "Pescadilla cocida"
// En el servidor: `docker compose exec app npm run catalogo:investigar`.
import { prisma } from '@nutrition/database';
import { research, settings, users } from '@nutrition/services';
import { createNutritionServer, toolName } from '../src/tools/nutritionServer';
import { loadAgentDefinitions } from '../src/runtime/agentDefs';
import { runAgent } from '../src/runtime/runAgent';
import { flushTraces, withTrace } from '../src/observability/tracer';
import { recordRuns } from '../src/observability/recordRuns';

/** Huecos del catálogo base detectados en producción (22-26/11/2026). */
const GAPS = ['Pimiento verde crudo', 'Acelgas cocidas', 'Guisantes cocidos', 'Calamar a la plancha', 'Solomillo de cerdo a la plancha',
  'Pollo cocido', 'Pescadilla cocida', 'Caldo de pollo', 'Ketchup'];

const asked = process.argv.slice(2);
const names = asked.length ? asked : [...GAPS, ...(await research.listEstimatedFoods()).map((f) => f.name)];
const BATCH = 4;
const user = await users.getDefaultUser();
const config = await settings.getModelConfig();
const agents = await loadAgentDefinitions(config.agents);
console.log(`Investigando ${names.length} alimentos en tandas de ${BATCH}…`);

let cost = 0;
for (let i = 0; i < names.length; i += BATCH) {
  const batch = names.slice(i, i + BATCH);
  const turnId = `catalogo-${Date.now()}`;
  const { server } = createNutritionServer({
    userId: user.id, isAdmin: true, turnId, timezone: user.timezone,
    photos: new Map(), artifacts: [], studiedCorrections: [],
  });
  const res = await withTrace({ name: 'catalogo-investigar', userId: user.id, input: batch.join(', '), tags: ['catalogo'] }, async (trace) => {
    // El gasto se apunta como el de cualquier turno: si no, la pestaña de gasto se queda corta frente a Anthropic.
    const r = await runAgent({
      label: 'food-research', mainAgent: 'food-research', model: config.agents.orchestrator, agents,
      prompt: `Investiga estos alimentos y dalos de alta (o actualiza los que estén como estimados):\n${batch.map((n) => `- ${n}`).join('\n')}`,
      mcpServers: { nutrition: server }, builtinTools: ['Skill', 'WebSearch', 'WebFetch'],
      allowedTools: ['Skill', 'WebSearch', 'WebFetch', toolName('search_food'), toolName('save_researched_food')],
      loadProject: true, maxTurns: 40, maxBudgetUsd: 0.5, trace,
      onStatus: (a, s) => console.log(`  · ${a}: ${s}`),
    });
    await recordRuns(turnId, r.stats, trace.traceId, user.id);
    return r;
  });
  cost += res.totalCostUsd;
  console.log(`\n[${batch.join(', ')}] ok=${res.ok} $${res.totalCostUsd.toFixed(4)}\n${res.text}\n`);
}
console.log(`Coste total: $${cost.toFixed(3)}`);
await flushTraces();
await prisma.$disconnect();
