// Banco de pruebas con fotos de verdad conocida: pasa cada foto por el flujo real (orquestador → Food Vision →
// registro) y compara lo registrado con lo esperado en cases.json. Gasta API.
//
//   npm run eval                                   # configuración guardada (pestaña Modelos) y razonamiento del .md
//   EVAL_VISION_MODEL=claude-sonnet-5-5 EVAL_VISION_EFFORT=medium EVAL_REPS=2 EVAL_LABEL=sonnet-medium npm run eval
//
// Métrica principal: error de gramos = |registrado − real| / real, por caso y de media. También kcal, coste y tiempo.
// Cada ejecución deja un JSON en evals/results/ para comparar variantes. Sale con código 1 si el error medio supera
// EVAL_MAX_ERR (por defecto 0,5): así se puede usar como freno antes de desplegar.
// Cada comida creada se borra al terminar el caso; los jueces no se ejecutan (no ensucia ni gasta de más).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { prisma } from '@nutrition/database';
import { catalog, meals, settings, users } from '@nutrition/services';
import { runChatTurn } from '../src/chatTurn';
import { HARNESS_DIR } from '../src/config';
import type { Effort } from '../src/runtime/agentDefs';

const { normalizeFoodName } = catalog;

interface Case {
  photo: string;
  text?: string;
  /** Gramos totales reales. */
  grams?: number;
  /** Error relativo tolerado para dar el caso por bueno (por defecto 0,3). */
  tolerance?: number;
  kcal?: [number, number];
  mustInclude: string[];
}

interface Outcome {
  photo: string; rep: number; ok: boolean; grams: number | null; expectedGrams: number | null; error: number | null;
  kcal: number | null; costUsd: number; seconds: number; items: string; note?: string;
}

const dir = path.join(HARNESS_DIR, 'evals');
const cases = (JSON.parse(readFileSync(path.join(dir, 'cases.json'), 'utf8')) as { cases: Case[] }).cases;
const only = process.env.EVAL_ONLY; // filtra por nombre de foto
const reps = Number(process.env.EVAL_REPS ?? 1);
const visionModel = process.env.EVAL_VISION_MODEL;
const visionEffort = process.env.EVAL_VISION_EFFORT as Effort | undefined;
const stored = await settings.getModelConfig();
const label = process.env.EVAL_LABEL ?? `${visionModel ?? stored.agents['food-vision']}-${visionEffort ?? 'md'}`;
const user = await users.getDefaultUser();
const outcomes: Outcome[] = [];

async function turnCost(turnId: string): Promise<number> {
  const runs = await prisma.agentRun.findMany({ where: { turnId }, select: { costUsd: true } });
  return runs.reduce((s, r) => s + r.costUsd, 0);
}

for (const c of cases.filter((x) => !only || x.photo.includes(only))) {
  const absPath = path.join(dir, 'photos', c.photo);
  if (!existsSync(absPath)) {
    console.log(`·  ${c.photo}: falta la foto en harness/evals/photos/, se salta`);
    continue;
  }
  for (let rep = 1; rep <= reps; rep++) {
    const started = Date.now();
    const turn = await runChatTurn({
      userId: user.id, text: c.text ?? '', photos: [{ key: `eval/${c.photo}`, absPath }], history: [],
      overrides: { judges: false, ...(visionModel ? { models: { 'food-vision': visionModel } } : {}), ...(visionEffort ? { effort: { 'food-vision': visionEffort } } : {}) },
    });
    const seconds = (Date.now() - started) / 1000;
    const costUsd = await turnCost(turn.turnId);
    const mealId = turn.artifacts.find((a) => a.type === 'meal')?.mealId;
    if (!mealId) {
      outcomes.push({ photo: c.photo, rep, ok: false, grams: null, expectedGrams: c.grams ?? null, error: null, kcal: null, costUsd, seconds, items: '', note: 'no registró comida' });
      console.log(`✗  ${c.photo} #${rep}: no se registró ninguna comida`);
      continue;
    }
    const meal = await meals.getMeal(user.id, mealId);
    const grams = meal.items.reduce((s, i) => s + i.grams, 0);
    const names = meal.items.map((i) => normalizeFoodName(i.food.name));
    const missing = c.mustInclude.filter((w) => !names.some((n) => n.includes(normalizeFoodName(w))));
    const error = c.grams ? Math.abs(grams - c.grams) / c.grams : null;
    const gramsOk = error === null || error <= (c.tolerance ?? 0.3);
    const kcalOk = !c.kcal || (meal.totals.kcal >= c.kcal[0] && meal.totals.kcal <= c.kcal[1]);
    const ok = gramsOk && kcalOk && missing.length === 0;
    const items = meal.items.map((i) => `${i.food.name} ${Math.round(i.grams)} g`).join(' · ');
    outcomes.push({ photo: c.photo, rep, ok, grams: Math.round(grams), expectedGrams: c.grams ?? null, error, kcal: Math.round(meal.totals.kcal), costUsd, seconds, items });
    const detail = c.grams ? `${Math.round(grams)} g (real ${c.grams} g, error ${Math.round((error ?? 0) * 100)} %)` : `${Math.round(meal.totals.kcal)} kcal (esperado ${c.kcal?.join('-')})`;
    console.log(`${ok ? '✓' : '✗'}  ${c.photo} #${rep}: ${detail} · ${costUsd.toFixed(3)} $ · ${seconds.toFixed(0)} s${missing.length ? ` · faltan: ${missing.join(', ')}` : ''}`);
    console.log(`     ${items}`);
    await meals.deleteMeal(user.id, mealId, 'DASHBOARD'); // recalcula el resumen del día
    await prisma.meal.delete({ where: { id: mealId } }).catch(() => undefined);
  }
}

const withError = outcomes.filter((o) => o.error !== null);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
// La mediana aguanta mejor un caso disparatado (una foto que sale al triple) que la media.
const median = (xs: number[]) => { const o = [...xs].sort((x, y) => x - y); const m = Math.floor(o.length / 2); return o.length ? (o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2) : 0; };
const summary = {
  label, at: new Date().toISOString(), visionModel: visionModel ?? stored.agents['food-vision'], visionEffort: visionEffort ?? 'md',
  passed: outcomes.filter((o) => o.ok).length, total: outcomes.length,
  meanGramsError: mean(withError.map((o) => o.error!)),
  medianGramsError: median(withError.map((o) => o.error!)),
  meanCostUsd: mean(outcomes.map((o) => o.costUsd)), meanSeconds: mean(outcomes.map((o) => o.seconds)),
  outcomes,
};
mkdirSync(path.join(dir, 'results'), { recursive: true });
const file = path.join(dir, 'results', `${summary.at.slice(0, 16).replace(/[:T]/g, '-')}-${label}.json`);
writeFileSync(file, JSON.stringify(summary, null, 2));
console.log(`\n[${label}] ${summary.passed}/${summary.total} correctos · error de gramos: media ${Math.round(summary.meanGramsError * 100)} %, mediana ${Math.round(summary.medianGramsError * 100)} % · ${summary.meanCostUsd.toFixed(3)} $/foto · ${summary.meanSeconds.toFixed(0)} s/foto`);
console.log(`Resultado guardado en ${path.relative(process.cwd(), file)}`);
await prisma.$disconnect();
process.exit(summary.meanGramsError > Number(process.env.EVAL_MAX_ERR ?? 0.5) ? 1 : 0);
