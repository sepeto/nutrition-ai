// Cálculo nutricional PURO (sin base de datos ni LLM). Todo número que ve el usuario sale de aquí.
import { EXTRA_KEYS, type ExtraRefs, type Extras, type ExtrasTotals, type Macros, type TimelinePoint, ZERO } from '@nutrition/shared';

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Macros de `grams` gramos de un alimento definido por 100 g. */
export function macrosFor(per100: Macros, grams: number): Macros {
  const q = grams / 100;
  return { kcal: r1(per100.kcal * q), proteinG: r1(per100.proteinG * q), carbsG: r1(per100.carbsG * q), fatG: r1(per100.fatG * q) };
}

export function sumMacros(list: Macros[]): Macros {
  const s = list.reduce(
    (a, m) => ({ kcal: a.kcal + m.kcal, proteinG: a.proteinG + m.proteinG, carbsG: a.carbsG + m.carbsG, fatG: a.fatG + m.fatG }),
    { ...ZERO },
  );
  return { kcal: r1(s.kcal), proteinG: r1(s.proteinG), carbsG: r1(s.carbsG), fatG: r1(s.fatG) };
}

/**
 * Limpia los extras de un alimento: fuera lo que no es un número, lo negativo y lo imposible frente a sus macros
 * (más azúcares que hidratos, más saturadas que grasa). Lo dudoso queda en `null`: mejor «no se sabe» que un dato falso.
 */
export function cleanExtras(per100: Macros, raw: Partial<Record<keyof Extras, unknown>> | null | undefined): Extras {
  const n = (v: unknown, max: number) => {
    if (v === null || v === undefined || v === '') return null;
    const x = Number(v);
    return Number.isFinite(x) && x >= 0 && x <= max + 0.5 ? r1(Math.min(x, max)) : null;
  };
  return {
    fiberG: n(raw?.fiberG, 100),
    sugarsG: n(raw?.sugarsG, per100.carbsG),
    satFatG: n(raw?.satFatG, per100.fatG),
    saltG: n(raw?.saltG, 100),
  };
}

/**
 * Referencias diarias de adulto: fibra ≥ 25 g (EFSA), grasa saturada < 10 % de las kcal del objetivo y sal < 5 g (OMS).
 */
export function extraReferences(goal: Macros): ExtraRefs {
  return { fiberMinG: 25, satFatMaxG: Math.round((goal.kcal * 0.1) / 9), saltMaxG: 5 };
}

/** Fibra, azúcares, saturadas y sal de una lista de ingredientes, con la parte de las kcal que tiene cada dato. */
export function extrasFor(items: { grams: number; kcal: number; extra100: Extras }[]): ExtrasTotals {
  const totalKcal = items.reduce((s, i) => s + i.kcal, 0);
  const totalGrams = items.reduce((s, i) => s + i.grams, 0);
  const out = {} as ExtrasTotals;
  for (const k of EXTRA_KEYS) {
    let g = 0;
    let known = 0;
    for (const i of items) {
      const v = i.extra100[k];
      if (v === null) continue;
      g += (v * i.grams) / 100;
      known += totalKcal > 0 ? i.kcal : i.grams; // sin kcal (agua, café) se reparte por peso
    }
    const whole = totalKcal > 0 ? totalKcal : totalGrams;
    out[k] = { g: r1(g), coverage: whole > 0 ? Math.round((known / whole) * 100) / 100 : 0 };
  }
  return out;
}

/**
 * Reparte las kcal entre los tres macros con los factores 4/4/9, ajustado para que la suma
 * coincida con las kcal del catálogo (que no siempre cuadran exactamente con 4/4/9: fibra, alcohol…).
 */
export function kcalByMacro(m: Macros): { protein: number; carbs: number; fat: number } {
  const raw = { protein: 4 * m.proteinG, carbs: 4 * m.carbsG, fat: 9 * m.fatG };
  const total = raw.protein + raw.carbs + raw.fat;
  if (total === 0) return { protein: 0, carbs: 0, fat: 0 };
  const k = m.kcal / total;
  return { protein: r1(raw.protein * k), carbs: r1(raw.carbs * k), fat: r1(raw.fat * k) };
}

/** Línea temporal acumulada: un punto por comida, en orden cronológico. */
export function buildTimeline(meals: { localMinutes: number; totals: Macros }[]): TimelinePoint[] {
  const acc = { ...ZERO, kcalFromProtein: 0, kcalFromCarbs: 0, kcalFromFat: 0 };
  return [...meals]
    .sort((a, b) => a.localMinutes - b.localMinutes)
    .map((meal) => {
      const split = kcalByMacro(meal.totals);
      acc.kcal += meal.totals.kcal;
      acc.proteinG += meal.totals.proteinG;
      acc.carbsG += meal.totals.carbsG;
      acc.fatG += meal.totals.fatG;
      acc.kcalFromProtein += split.protein;
      acc.kcalFromCarbs += split.carbs;
      acc.kcalFromFat += split.fat;
      return {
        minutes: meal.localMinutes,
        kcal: r1(acc.kcal), proteinG: r1(acc.proteinG), carbsG: r1(acc.carbsG), fatG: r1(acc.fatG),
        kcalFromProtein: r1(acc.kcalFromProtein), kcalFromCarbs: r1(acc.kcalFromCarbs), kcalFromFat: r1(acc.kcalFromFat),
      };
    });
}
