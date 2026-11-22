// Juez externo: saca los casos que evaluaría un juez (rúbrica, encargo, respuesta, fotos y correcciones del
// usuario) para que los puntúe alguien de fuera de la app —p. ej. Claude Code con la suscripción— y luego
// guarda esas notas como veredictos normales (JudgeVerdict), comparables con los de los jueces por API.
//   npm run juez -- exportar [--horas 24] [--turno <turnId>]... [--agente food-vision] [--rehacer] --salida <dir>
//   npm run juez -- importar --modelo <id> [notas.json]   (o por stdin: [{ "agentRunId", "score", "rationale" }])
// La nota se guarda con judgeModel = "<modelo> · claude-code": el modelo real con el que corre Claude Code.
// En producción se lanza con infrastructure/prod/juez-externo.sh, que trae y lleva los ficheros.
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '@nutrition/database';
import { createImageStorage, runs } from '@nutrition/services';
import { JUDGED_AGENTS } from '@nutrition/shared';
import { PROJECT_ROOT, RUBRICS_DIR } from '../src/config';

const EXTERNAL_SUFFIX = ' · claude-code';
const isExternal = (judgeModel: string) => judgeModel.endsWith(EXTERNAL_SUFFIX);

const [cmd, ...rest] = process.argv.slice(2);
const flags = new Map<string, string[]>();
const pos: string[] = [];
for (let i = 0; i < rest.length; i++) {
  const a = rest[i]!;
  if (!a.startsWith('--')) { pos.push(a); continue; }
  const next = rest[i + 1];
  const v = next && !next.startsWith('--') ? (i++, next) : 'true';
  flags.set(a.slice(2), [...(flags.get(a.slice(2)) ?? []), v]);
}
const flag = (k: string) => flags.get(k)?.[0];

async function exportCases() {
  const out = flag('salida');
  if (!out) throw new Error('Falta --salida <dir>');
  const turnIds = flags.get('turno');
  const agents = flags.get('agente') ?? [...JUDGED_AGENTS];
  const since = new Date(Date.now() - Number(flag('horas') ?? 24) * 36e5);
  const storage = createImageStorage(PROJECT_ROOT);

  const rows = await prisma.agentRun.findMany({
    where: { agent: { in: agents }, status: 'OK', ...(turnIds ? { turnId: { in: turnIds } } : { createdAt: { gte: since } }) },
    include: { verdicts: true },
    orderBy: { createdAt: 'asc' },
  });
  const pending = flag('rehacer') ? rows : rows.filter((r) => !r.verdicts.some((v) => isExternal(v.judgeModel)));

  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const index = [];
  for (const run of pending) {
    const dir = path.join(out, run.id);
    await mkdir(dir);
    const meals = await prisma.meal.findMany({
      where: { clientRequestId: { startsWith: `${run.turnId}:` } },
      include: { items: { include: { food: true } }, corrections: { orderBy: { createdAt: 'asc' } } },
    });
    // Fotos: las de las comidas del turno y, si no registró ninguna, las del mensaje del usuario que lo abrió.
    let keys = meals.map((m) => m.photoPath).filter((k): k is string => !!k);
    if (!keys.length) {
      const reply = await prisma.chatMessage.findFirst({ where: { turnId: run.turnId, role: 'ASSISTANT' } });
      const asked = reply && (await prisma.chatMessage.findFirst({ where: { userId: reply.userId, role: 'USER', createdAt: { lte: reply.createdAt } }, orderBy: { createdAt: 'desc' } }));
      keys = ((asked?.attachments as { path: string }[] | null) ?? []).map((a) => a.path);
    }
    const photos: string[] = [];
    for (const [i, key] of [...new Set(keys)].entries()) {
      const name = `foto-${i + 1}${path.extname(key)}`;
      await copyFile(await storage.localPath(key), path.join(dir, name)).then(() => photos.push(name), () => undefined);
    }

    const tools = ((run.toolCalls as { name: string; ok: boolean }[] | null) ?? []).map((t) => `${t.name}${t.ok ? '' : ' (falló)'}`).join(', ') || 'ninguna';
    const registered = meals.map((m) => `### ${m.name}${m.deletedAt ? ' (borrada)' : ''}\n` + m.items.map((it) =>
      `- ${it.food.name}: estimado ${it.gramsEstimated} g → vigente ${it.gramsConfirmed} g${it.removedAt ? ' (quitado)' : ''}`).join('\n')).join('\n\n');
    const corrections = meals.flatMap((m) => m.corrections).map((c) => `- ${c.field}: «${c.oldValue ?? '—'}» → «${c.newValue ?? '—'}»`).join('\n');
    const caso =
      `# Caso ${run.id}\n\nAgente: ${run.agent} · modelo: ${run.model} · ${run.createdAt.toISOString()} · turno ${run.turnId}\n\n` +
      `## Rúbrica\n${await readFile(path.join(RUBRICS_DIR, `${run.agent}.md`), 'utf8')}\n\n` +
      `## Encargo que recibió el agente\n${run.inputSummary ?? '(vacío)'}\n\n` +
      (photos.length ? `## Fotos (en esta carpeta)\n${photos.map((p) => `- ${p}`).join('\n')}\n\n` : '') +
      `## Herramientas que usó\n${tools}\n\n## Respuesta del agente\n${run.outputSummary ?? '(vacía)'}\n\n` +
      (registered ? `## Lo que quedó registrado\n${registered}\n\n` : '') +
      `## Correcciones posteriores del usuario (la verdad, si las hay)\n${corrections || 'Ninguna.'}\n`;
    await writeFile(path.join(dir, 'caso.md'), caso);
    index.push({ agentRunId: run.id, agent: run.agent, model: run.model, createdAt: run.createdAt, photos: photos.length, corrections: meals.flatMap((m) => m.corrections).length });
  }
  await writeFile(path.join(out, 'casos.json'), JSON.stringify(index, null, 2));
  console.log(`${index.length} casos en ${out} (${rows.length - pending.length} ya tenían nota del juez externo)`);
}

async function importVerdicts() {
  const model = flag('modelo');
  if (!model || !/^claude-[a-z0-9.-]+$/.test(model)) throw new Error('Falta --modelo <id del modelo que ha puntuado, p. ej. claude-opus-5-5>');
  const judgeModel = `${model}${EXTERNAL_SUFFIX}`;
  const raw = pos[0] ? await readFile(pos[0], 'utf8') : await new Promise<string>((ok) => {
    let s = '';
    process.stdin.on('data', (d) => (s += d)).on('end', () => ok(s));
  });
  const items = JSON.parse(raw) as { agentRunId: string; score: number; rationale: string }[];
  let n = 0;
  for (const v of items) {
    if (typeof v.score !== 'number' || v.score < 0 || v.score > 10 || !v.rationale?.trim()) throw new Error(`Nota no válida para ${v.agentRunId}`);
    if (!(await runs.getRun(v.agentRunId))) throw new Error(`No existe la ejecución ${v.agentRunId}`);
    // Re-evaluar sustituye la nota anterior del juez externo en vez de duplicarla.
    await prisma.judgeVerdict.deleteMany({ where: { agentRunId: v.agentRunId, judgeModel: { endsWith: EXTERNAL_SUFFIX } } });
    await runs.recordVerdict({ agentRunId: v.agentRunId, judgeModel, score: v.score, rationale: v.rationale.trim() });
    n++;
  }
  console.log(`${n} notas guardadas como «${judgeModel}»`);
}

const commands: Record<string, () => Promise<void>> = { exportar: exportCases, importar: importVerdicts };
const run = commands[cmd ?? ''];
if (!run) {
  console.error('Uso: juez exportar --salida <dir> [--horas N] [--turno id] [--agente a] [--rehacer] · juez importar --modelo <id> [notas.json]');
  process.exit(1);
}
run().then(() => prisma.$disconnect(), async (e: Error) => {
  console.error(e.message);
  await prisma.$disconnect();
  process.exit(1);
});
