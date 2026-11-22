// Evaluación con fotos de referencia: pasa cada foto por el flujo real (orquestador → Food Vision → registro)
// y compara lo registrado con lo esperado en cases.json. Gasta API.   Uso:  npm run eval
//
// Cada comida creada se borra al terminar el caso, así que no ensucia tus datos.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { prisma } from '@nutrition/database';
import { catalog, meals, users } from '@nutrition/services';
import { runChatTurn } from '../src/chatTurn';
import { HARNESS_DIR } from '../src/config';
import { flushTraces } from '../src/observability/tracer';

const { normalizeFoodName } = catalog;

interface Case {
  photo: string;
  text?: string;
  /** Rango aceptable de calorías totales. */
  kcal: [number, number];
  /** Palabras que deben aparecer en algún ingrediente registrado. */
  mustInclude: string[];
}

const dir = path.join(HARNESS_DIR, 'evals');
const cases = (JSON.parse(readFileSync(path.join(dir, 'cases.json'), 'utf8')) as { cases: Case[] }).cases;
const user = await users.getDefaultUser();
let passed = 0;

for (const c of cases) {
  const absPath = path.join(dir, 'photos', c.photo);
  if (!existsSync(absPath)) {
    console.log(`·  ${c.photo}: falta la foto en harness/evals/photos/, se salta`);
    continue;
  }
  const turn = await runChatTurn({ userId: user.id, text: c.text ?? '', photos: [{ key: `eval/${c.photo}`, absPath }], history: [] });
  const mealId = turn.artifacts.find((a) => a.type === 'meal')?.mealId;
  if (!mealId) {
    console.log(`✗  ${c.photo}: no se registró ninguna comida`);
    continue;
  }
  const meal = await meals.getMeal(user.id, mealId);
  const names = meal.items.map((i) => normalizeFoodName(i.food.name));
  const missing = c.mustInclude.filter((w) => !names.some((n) => n.includes(normalizeFoodName(w))));
  const kcalOk = meal.totals.kcal >= c.kcal[0] && meal.totals.kcal <= c.kcal[1];
  const ok = kcalOk && missing.length === 0;
  if (ok) passed++;
  console.log(`${ok ? '✓' : '✗'}  ${c.photo}: ${Math.round(meal.totals.kcal)} kcal (esperado ${c.kcal[0]}-${c.kcal[1]})${missing.length ? ` · faltan: ${missing.join(', ')}` : ''}`);
  console.log(`     ${meal.items.map((i) => `${i.food.name} ${Math.round(i.grams)} g`).join(' · ')}`);
  await meals.deleteMeal(user.id, mealId, 'DASHBOARD'); // recalcula el resumen del día
  await prisma.meal.delete({ where: { id: mealId } }).catch(() => undefined);
}

console.log(`\n${passed}/${cases.length} casos correctos`);
await new Promise((r) => setTimeout(r, Number(process.env.EVAL_WAIT_MS ?? 30000))); // deja terminar a los jueces
await flushTraces();
await prisma.$disconnect();
process.exit(0);
