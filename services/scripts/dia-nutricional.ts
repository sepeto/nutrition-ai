// Migración única al día nutricional de 7:00 a 7:00 (26-11-2026): recoloca las comidas ya registradas de
// madrugada en el día anterior y recalcula los resúmenes de los días tocados. Idempotente.
//   npm run dia:migrar             → solo enseña qué cambiaría
//   npm run dia:migrar -- --aplicar
// En el servidor: `docker compose exec app npm run dia:migrar -- --aplicar`.
import { prisma } from '@nutrition/database';
import { recomputeDailySummary } from '../src/summaries';
import { nutritionDay } from '../src/time';

const apply = process.argv.includes('--aplicar');
const meals = await prisma.meal.findMany({ include: { user: { select: { timezone: true, name: true } } } });
const changes = meals
  .map((m) => ({ m, next: nutritionDay(m.eatenAt, m.user.timezone) }))
  .filter(({ m, next }) => next.date !== m.localDate || next.minutes !== m.localMinutes);

for (const { m, next } of changes) console.log(`${m.user.name} · ${m.name}: ${m.localDate} ${m.localMinutes} → ${next.date} ${next.minutes}`);
console.log(`${changes.length} de ${meals.length} comidas cambian de día o de minuto.`);

if (apply && changes.length) {
  await prisma.$transaction(async (tx) => {
    const days = new Set<string>();
    for (const { m, next } of changes) {
      await tx.meal.update({ where: { id: m.id }, data: { localDate: next.date, localMinutes: next.minutes } });
      days.add(`${m.userId}|${m.localDate}`).add(`${m.userId}|${next.date}`);
    }
    for (const d of days) {
      const [userId, date] = d.split('|') as [string, string];
      await recomputeDailySummary(tx, userId, date);
    }
  }, { timeout: 120_000 });
  console.log('Aplicado.');
}
await prisma.$disconnect();
