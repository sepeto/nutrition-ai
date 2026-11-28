// Calidad de la dieta: lista cerrada de etiquetas de alimento, los seis micronutrientes con su referencia y el DTO
// semanal («Calidad de la semana»). Los números los calcula `services/quality.ts`; aquí solo está el contrato.

/**
 * Etiquetas de un alimento del catálogo. Lista cerrada: los contadores semanales salen de contarlas.
 * La variedad vegetal no es una etiqueta: es la lista `plants` del alimento (qué plantas distintas lleva).
 */
export const FOOD_TAGS = ['FRUIT_VEG', 'LEGUME', 'WHOLE_GRAIN', 'NUTS_SEEDS', 'OILY_FISH', 'FERMENTED', 'ALCOHOL'] as const;
export type FoodTag = (typeof FOOD_TAGS)[number];

/** Micronutrientes por 100 g. `null` = no se sabe (no es lo mismo que 0). */
export const MICRO_KEYS = ['ironMg', 'calciumMg', 'vitB12Ug', 'vitDUg', 'potassiumMg', 'magnesiumMg'] as const;
export type MicroKey = (typeof MICRO_KEYS)[number];
export type Micros = Record<MicroKey, number | null>;
export const NO_MICROS: Micros = { ironMg: null, calciumMg: null, vitB12Ug: null, vitDUg: null, potassiumMg: null, magnesiumMg: null };

/**
 * Valores de referencia de nutrientes (VRN) de la UE para adultos: Reglamento (UE) n.º 1169/2011, anexo XIII.
 * Son los de las etiquetas («% VRN»), iguales para todos: orientan, no son una pauta personal ni un diagnóstico.
 */
export const MICRO_REFERENCE: Record<MicroKey, number> = { ironMg: 14, calciumMg: 800, vitB12Ug: 2.5, vitDUg: 5, potassiumMg: 2000, magnesiumMg: 375 };
export const MICRO_LABEL: Record<MicroKey, string> = { ironMg: 'Hierro', calciumMg: 'Calcio', vitB12Ug: 'Vitamina B12', vitDUg: 'Vitamina D', potassiumMg: 'Potasio', magnesiumMg: 'Magnesio' };
export const MICRO_UNIT: Record<MicroKey, 'mg' | 'µg'> = { ironMg: 'mg', calciumMg: 'mg', vitB12Ug: 'µg', vitDUg: 'µg', potassiumMg: 'mg', magnesiumMg: 'mg' };

/** Referencias de los contadores: 30 plantas distintas a la semana, 5 raciones de fruta y verdura al día (ración de 80 g). */
export const PLANTS_WEEK_TARGET = 30;
export const FRUIT_VEG_DAY_REFERENCE = 5;
export const FRUIT_VEG_SERVING_G = 80;
/** Una unidad de alcohol = 10 g de alcohol puro (unidad de bebida estándar en España). */
export const ALCOHOL_UNIT_G = 10;

/**
 * Cobertura de un indicador: `coverage` (0-1) es la parte de las kcal comidas que viene de alimentos con ese dato.
 * `atLeast` = la cobertura no llega al mínimo para dar la cifra por completa: hay que pintarla como «≥».
 */
export interface Covered {
  coverage: number;
  atLeast: boolean;
}

export interface MicroWeekDTO extends Covered {
  key: MicroKey;
  /** Media diaria de los días con registro, en la unidad del nutriente (`MICRO_UNIT`). */
  dailyAvg: number;
  reference: number;
  /** `dailyAvg` como % de la referencia. */
  pct: number;
}

/** Calidad de la dieta en 7 días (de `from` a `to`, ambos incluidos). Todo son recuentos y sumas hechos por código. */
export interface WeeklyQualityDTO {
  from: string;
  to: string;
  /** Días del periodo con alguna comida: las medias diarias se hacen sobre ellos. */
  daysWithData: number;
  /** Plantas distintas (verduras, frutas, legumbres, cereales integrales, frutos secos, semillas, hierbas). */
  plants: Covered & { count: number; target: number; names: string[] };
  /** Veces que se ha comido un fermentado (yogur, kéfir, queso curado, chucrut…). */
  fermented: Covered & { servings: number };
  /** Raciones de 80 g de fruta y verdura por día, de media. */
  fruitVeg: Covered & { servingsPerDay: number; reference: number };
  /** Comidas de la semana con legumbre / con pescado azul. */
  legumes: Covered & { times: number };
  oilyFish: Covered & { times: number };
  /** % de las kcal de la semana que viene de alimentos NOVA 4. */
  ultraProcessed: Covered & { pctKcal: number };
  /** Unidades de alcohol de la semana (1 unidad = 10 g de alcohol puro). */
  alcohol: Covered & { units: number };
  micros: MicroWeekDTO[];
}
