// Reconstruye los ficheros de reglas aprendidas (rules/learned/*.md) desde la base de datos.
// Uso: `npm run reglas:reconstruir`. En el servidor: `dc exec app npm run reglas:reconstruir`.
// Para después de restaurar una copia: las reglas viven en PostgreSQL y los .md son su copia para los agentes.
import { prisma } from '@nutrition/database';
import { learning } from '@nutrition/services';
import { LEARNED_RULES_DIR } from '../src/config';

const r = await learning.rebuildLearnedRules(LEARNED_RULES_DIR);
for (const f of r.written) console.log(`✓  escrita   ${f}`);
for (const f of r.kept) console.log(`·  ya estaba ${f}`);
console.log(`Reglas de alimentos aceptadas: ${r.written.length + r.kept.length} · reescritas ${r.written.length} · en ${LEARNED_RULES_DIR}`);
await prisma.$disconnect();
