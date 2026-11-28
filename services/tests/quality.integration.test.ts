// Calidad de la semana contra el PostgreSQL real: lo que se registra sale en los contadores (sin cruzar usuarios), un
// alimento nuevo nace etiquetado, y el etiquetado en bloque no pisa lo ya revisado y se puede relanzar.
// Crea sus usuarios y sus alimentos («calidad de prueba …») y los borra.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nutrition/database';
import { catalog, meals, quality, time } from '../src/index';

const PREFIX = 'calidad de prueba';
let userId: string;
let otherId: string;

beforeAll(async () => {
  userId = (await prisma.user.create({ data: { name: 'test-calidad' } })).id;
  otherId = (await prisma.user.create({ data: { name: 'test-calidad-otro' } })).id;
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
  await prisma.foodCatalog.deleteMany({ where: { normalizedName: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe('calidad de la semana (base de datos)', () => {
  it('cuenta lo registrado en los últimos 7 días, solo lo del usuario', async () => {
    const id = async (name: string) => (await catalog.searchLocal(name))[0]!.id;
    const [lentils, yogurt, beer] = await Promise.all([id('lentejas cocidas'), id('yogur natural'), id('cerveza')]);
    const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();
    await meals.logMeal(userId, { name: 'Lentejas', eatenAt: daysAgo(1), items: [{ foodId: lentils, grams: 300 }, { foodId: beer, grams: 330 }] });
    await meals.logMeal(userId, { name: 'Yogur', eatenAt: daysAgo(1), items: [
      { foodId: yogurt, grams: 125 },
      // Alimento nuevo, estimado: nace etiquetado por su nombre (fermentado) y sin micronutrientes.
      { name: 'Calidad de prueba kimchi', grams: 50, estimatedPer100: { kcal: 20, proteinG: 1.5, carbsG: 2.5, fatG: 0.4 } },
    ] });
    await meals.logMeal(userId, { name: 'Lentejas de hace un mes', eatenAt: daysAgo(30), items: [{ foodId: lentils, grams: 300 }] });
    const removed = await meals.logMeal(userId, { name: 'Borrada', eatenAt: daysAgo(2), items: [{ foodId: lentils, grams: 300 }] });
    await meals.deleteMeal(userId, removed.id, 'DASHBOARD');

    const end = time.today('Europe/Madrid');
    const q = await quality.getWeekQuality(userId, end);
    expect(q).toMatchObject({ to: end, from: time.addDays(end, -6), daysWithData: 1 });
    expect(q.plants).toMatchObject({ count: 1, names: ['lenteja'], coverage: 1, atLeast: false });
    expect(q.legumes.times).toBe(1); // ni la de hace un mes ni la borrada
    expect(q.fermented.servings).toBe(2); // yogur y kimchi
    expect(q.alcohol).toMatchObject({ units: 1.3, coverage: 1 }); // 330 g de cerveza al 5 % vol
    expect(q.ultraProcessed).toMatchObject({ pctKcal: 0, atLeast: false }); // el kimchi no tiene NOVA, pero son 10 kcal
    const iron = q.micros.find((m) => m.key === 'ironMg')!;
    expect(iron).toMatchObject({ dailyAvg: 10, reference: 14, pct: 71 }); // 300 g de lentejas × 3,3 mg + 125 g de yogur × 0,1 mg
    expect(iron.coverage).toBeGreaterThan(0.9);

    const kimchi = await prisma.foodCatalog.findUniqueOrThrow({ where: { normalizedName: `${PREFIX} kimchi` } });
    expect(kimchi).toMatchObject({ source: 'ESTIMATED', tags: ['FERMENTED'], tagsReviewed: true, iron100: null });

    const other = await quality.getWeekQuality(otherId, end);
    expect(other).toMatchObject({ daysWithData: 0, plants: { count: 0 }, legumes: { times: 0 }, fermented: { servings: 0 }, alcohol: { units: 0 } });
  });

  it('etiquetado en bloque: etiqueta lo que no está revisado, rellena la graduación y no pisa lo puesto a mano', async () => {
    const base = { source: 'USER' as const, protein100: 0, carbs100: 0, fat100: 0 };
    await prisma.foodCatalog.createMany({ data: [
      { ...base, name: 'Calidad de prueba ginebra', normalizedName: `${PREFIX} ginebra`, kcal100: 231 },
      { ...base, name: 'Calidad de prueba garbanzos con espinacas', normalizedName: `${PREFIX} garbanzos con espinacas`, kcal100: 0 },
      // Etiquetado a mano con algo que las palabras clave no dirían: no se toca.
      { ...base, name: 'Calidad de prueba salmón', normalizedName: `${PREFIX} salmon`, kcal100: 0, tags: ['LEGUME'], plants: ['a mano'], tagsReviewed: true },
      { ...base, name: 'Calidad de prueba xyzzy', normalizedName: `${PREFIX} xyzzy`, kcal100: 0 },
    ] });
    const where = { normalizedName: { startsWith: PREFIX }, source: 'USER' as const };
    const first = await quality.tagCatalog(undefined, where);
    expect(first).toMatchObject({ total: 4, reviewed: 3, tagged: 3, unrecognized: 1, alcoholFilled: 1 });
    const row = (name: string) => prisma.foodCatalog.findUniqueOrThrow({ where: { normalizedName: `${PREFIX} ${name}` } });
    expect(await row('ginebra')).toMatchObject({ tags: ['ALCOHOL'], tagsReviewed: true, alcoholVol: 41.8 });
    expect(await row('garbanzos con espinacas')).toMatchObject({ tags: ['LEGUME'], plants: ['espinaca', 'garbanzo'], tagsReviewed: true });
    expect(await row('salmon')).toMatchObject({ tags: ['LEGUME'], plants: ['a mano'] });
    expect(await row('xyzzy')).toMatchObject({ tags: [], tagsReviewed: false });

    // Relanzarlo no cambia nada.
    expect(await quality.tagCatalog(undefined, where)).toMatchObject({ reviewed: 3, unrecognized: 1, alcoholFilled: 0 });
    expect(await row('ginebra')).toMatchObject({ tags: ['ALCOHOL'], alcoholVol: 41.8 });
  });

  it('`--rehacer`: vuelve a etiquetar lo ya revisado por una pasada anterior, pero no el catálogo base (semilla)', async () => {
    const kcal = { protein100: 0, carbs100: 0, fat100: 0 };
    await prisma.foodCatalog.createMany({ data: [
      // Como los dejaban las reglas viejas: «cóctel» era alcohol (con la graduación deducida de sus kcal) y «Fanta naranja», fruta.
      { ...kcal, source: 'ESTIMATED', name: 'Calidad de prueba cóctel de gambas', normalizedName: `${PREFIX} coctel de gambas`, kcal100: 231, tags: ['ALCOHOL'], tagsReviewed: true, alcoholVol: 41.8 },
      { ...kcal, source: 'OPEN_FOOD_FACTS', name: 'Calidad de prueba Fanta naranja', normalizedName: `${PREFIX} fanta naranja`, kcal100: 40, tags: ['FRUIT_VEG'], plants: ['naranja'], tagsReviewed: true },
      // Bien etiquetado ya: no se escribe. No reconocible: se deja como estaba.
      { ...kcal, source: 'ESTIMATED', name: 'Calidad de prueba lentejas', normalizedName: `${PREFIX} lentejas`, kcal100: 100, tags: ['LEGUME'], plants: ['lenteja'], tagsReviewed: true },
      { ...kcal, source: 'ESTIMATED', name: 'Calidad de prueba plugh', normalizedName: `${PREFIX} plugh`, kcal100: 100, tags: ['OILY_FISH'], tagsReviewed: true },
      // Del catálogo base, etiquetado a mano con algo que las palabras clave no dirían: intocable.
      { ...kcal, source: 'CATALOG', name: 'Calidad de prueba vino de la casa', normalizedName: `${PREFIX} vino de la casa`, kcal100: 0, tags: [], plants: ['a mano'], tagsReviewed: true },
    ] });
    const where = { normalizedName: { startsWith: PREFIX }, source: { in: ['ESTIMATED', 'OPEN_FOOD_FACTS', 'CATALOG'] as ('ESTIMATED' | 'OPEN_FOOD_FACTS' | 'CATALOG')[] } };
    const row = (name: string) => prisma.foodCatalog.findUniqueOrThrow({ where: { normalizedName: `${PREFIX} ${name}` } });

    // Sin la opción, lo revisado no se toca.
    expect(await quality.tagCatalog(undefined, where)).toMatchObject({ retagged: 0 });
    expect(await row('coctel de gambas')).toMatchObject({ tags: ['ALCOHOL'] });

    const lines: string[] = [];
    expect(await quality.tagCatalog((l) => lines.push(l), where, { redo: true })).toMatchObject({ retagged: 2, unrecognized: 0 });
    expect(await row('coctel de gambas')).toMatchObject({ tags: [], plants: [], tagsReviewed: true, alcoholVol: null }); // y pierde la graduación deducida
    expect(await row('fanta naranja')).toMatchObject({ tags: [], plants: [], tagsReviewed: true });
    expect(await row('lentejas')).toMatchObject({ tags: ['LEGUME'], plants: ['lenteja'] });
    expect(await row('plugh')).toMatchObject({ tags: ['OILY_FISH'], tagsReviewed: true });
    expect(await row('vino de la casa')).toMatchObject({ tags: [], plants: ['a mano'], alcoholVol: null });
    expect(lines.filter((l) => l.startsWith('↻'))).toHaveLength(2);
    expect(lines.join('\n')).toContain('ALCOHOL  →  sin etiquetas · graduación quitada');
    // Repetirlo no cambia nada.
    expect(await quality.tagCatalog(undefined, where, { redo: true })).toMatchObject({ retagged: 0, alcoholFilled: 0 });
  });
});
