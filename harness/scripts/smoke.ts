// Prueba de humo del harness contra Claude REAL (gasta tokens). Uso:
//   npm run smoke -w @nutrition/harness -- "he desayunado 60 g de avena con un plátano"
//   npm run smoke -w @nutrition/harness -- "¿qué es esto?" ruta/a/foto.jpg
import path from 'node:path';
import { prisma } from '@nutrition/database';
import { users } from '@nutrition/services';
import { flushTraces, runChatTurn } from '../src/index';

const [text = 'Hola, ¿cómo llevo el día?', photo] = process.argv.slice(2);
const user = await users.getDefaultUser();
const started = Date.now();
const result = await runChatTurn({
  userId: user.id, text, history: [],
  photos: photo ? [{ key: path.basename(photo), absPath: path.resolve(photo) }] : [],
  onStatus: (agent, status) => console.log(`  · ${agent}: ${status}`),
  onArtifact: (a) => console.log('  ◆ artefacto', JSON.stringify(a)),
});
console.log(`\n${result.text}\n`);
console.log(`ok=${result.ok} · ${((Date.now() - started) / 1000).toFixed(1)} s · agentes: ${result.agents.map((a) => `${a.agent}(${a.model})`).join(', ')}`);

// Deja terminar a los jueces (van en segundo plano) antes de salir, para ver sus filas.
await new Promise((r) => setTimeout(r, Number(process.env.SMOKE_WAIT_MS ?? 45000)));
const rows = await prisma.agentRun.findMany({ where: { turnId: result.turnId }, include: { verdicts: true }, orderBy: { createdAt: 'asc' } });
for (const r of rows) {
  console.log(`  ${r.agent.padEnd(16)} ${r.model.padEnd(20)} in=${r.inputTokens} out=${r.outputTokens} cache=${r.cacheReadTokens} $${r.costUsd.toFixed(4)} ${r.latencyMs} ms ${r.status} ${r.verdicts.map((v) => `nota=${v.score} meta=${v.metaAgrees}`).join(' ')}`);
}
await flushTraces();
await prisma.$disconnect();
