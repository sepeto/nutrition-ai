// Frenos de cantidades: reglas fijas (sin modelo) que detectan estimaciones de gramos fuera de lo razonable para
// UNA persona. No bloquean el registro: devuelven avisos para que el agente revise o pregunte, y quedan en los logs.
// Nacen de un fallo real: una sartén de verduras en una sola capa (~140 g) registrada como 490 g.
import { normalizeFoodName } from './catalog';

export interface PortionItem {
  name: string;
  grams: number;
}

/** Topes por persona y comida. Por encima no es imposible, pero merece una segunda mirada. */
export const PORTION_LIMITS = { vegetables: 350, fat: 40, item: 450, total: 900 } as const;

// Prefijos (cubren plurales: champiñones, tomates…) y palabras cortas exactas que darían falsos positivos (col ≠ cola).
const VEGETABLE = /\b(lechuga|tomate|pimiento|cebolla|zanahoria|calabacin|brocoli|champinon|seta|espinaca|acelga|judia|berenjena|coliflor|repollo|pepino|esparrago|puerro|apio|verdura|alcachofa|calabaza|rucula|canonigo|escarola|col\b|ajos?\b)/;
const FAT = /\b(aceite|mantequilla|mayonesa|manteca|margarina)\b/;

/** Avisos legibles (en español) para el agente. Lista vacía = cantidades razonables. */
export function portionWarnings(items: PortionItem[]): string[] {
  const named = items.map((i) => ({ ...i, n: normalizeFoodName(i.name) }));
  const warnings: string[] = [];
  const veg = named.filter((i) => VEGETABLE.test(i.n));
  const vegGrams = veg.reduce((s, i) => s + i.grams, 0);
  if (vegGrams > PORTION_LIMITS.vegetables) {
    warnings.push(`La verdura suma ${Math.round(vegGrams)} g (más de ${PORTION_LIMITS.vegetables} g para una persona). Comprueba con la referencia de tamaño: en una sartén o plato en una sola capa suele ser mucho menos.`);
  }
  for (const i of named) {
    if (FAT.test(i.n) && i.grams > PORTION_LIMITS.fat) warnings.push(`${i.name}: ${Math.round(i.grams)} g de grasa añadida es mucho (más de ${PORTION_LIMITS.fat} g).`);
    else if (i.grams > PORTION_LIMITS.item) warnings.push(`${i.name}: ${Math.round(i.grams)} g es una ración muy grande (más de ${PORTION_LIMITS.item} g).`);
  }
  const total = named.reduce((s, i) => s + i.grams, 0);
  if (total > PORTION_LIMITS.total) warnings.push(`El plato suma ${Math.round(total)} g (más de ${PORTION_LIMITS.total} g para una persona).`);
  return warnings;
}
