// Cálculo nutricional PURO (sin base de datos ni LLM). Todo número que ve el usuario sale de aquí.
import { type Macros, type TimelinePoint, ZERO } from '@nutrition/shared';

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
