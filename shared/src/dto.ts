// Formas de datos que viajan entre API y web (y que devuelven las herramientas de los agentes).
// Las del ejercicio están en `exercise.ts`.
import type { DayExerciseDTO, EnergyDTO } from './exercise';

export interface Macros {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}
export const ZERO: Macros = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

/** Lo que se sabe de un alimento además de los macros, por 100 g. `null` = no se sabe (no es lo mismo que 0). */
export interface Extras {
  fiberG: number | null;
  sugarsG: number | null;
  satFatG: number | null;
  saltG: number | null;
}
export const EXTRA_KEYS = ['fiberG', 'sugarsG', 'satFatG', 'saltG'] as const;
export type ExtraKey = (typeof EXTRA_KEYS)[number];
export const NO_EXTRAS: Extras = { fiberG: null, sugarsG: null, satFatG: null, saltG: null };

/**
 * Suma de un extra en una comida o un día. `coverage` (0-1) es la parte de las kcal que viene de alimentos con
 * ese dato: con 1 la suma es completa; por debajo, `g` es un mínimo (faltan los alimentos sin dato).
 */
export interface ExtraTotal {
  g: number;
  coverage: number;
}
export type ExtrasTotals = Record<ExtraKey, ExtraTotal>;

/** Los azúcares no llevan referencia: el dato es de azúcares totales (incluye fruta y leche) y el límite de la OMS es de azúcares libres. */
export interface ExtraRefs {
  fiberMinG: number;
  satFatMaxG: number;
  saltMaxG: number;
}

export type FoodSource = 'CATALOG' | 'OPEN_FOOD_FACTS' | 'ESTIMATED' | 'USER' | 'RESEARCHED';

/** El día nutricional empieza a las 7:00: lo comido de madrugada cuenta para el día anterior. */
export const DAY_START_MINUTES = 7 * 60;

/** Una fuente web de la que salió un alimento investigado (RESEARCHED). */
export interface FoodSourceRef {
  title: string;
  url: string;
}
export type MealType = 'BREAKFAST' | 'LUNCH' | 'SNACK' | 'DINNER' | 'OTHER';

export interface FoodDTO {
  id: string;
  name: string;
  brand: string | null;
  source: FoodSource;
  per100: Macros;
  /** Fibra, azúcares, saturadas y sal por 100 g (cada uno puede faltar). */
  extra100: Extras;
  /** Solo envasados: ingredientes de la etiqueta, alérgenos, trazas («puede contener») y grado NOVA (1-4). */
  ingredients: string | null;
  allergens: string[];
  traces: string[];
  novaGroup: number | null;
  /** Solo en RESEARCHED: las fuentes web cuya media dio los valores. */
  sources?: FoodSourceRef[];
}

export interface MealItemDTO extends Macros {
  id: string;
  food: FoodDTO;
  gramsEstimated: number;
  grams: number;
  confidence: number | null;
}

export interface MealDTO {
  id: string;
  name: string;
  type: MealType;
  /** REPEAT = «lo de siempre»: copiada de una comida anterior con un toque, sin LLM. */
  source: 'PHOTO' | 'TEXT' | 'MANUAL' | 'REPEAT';
  eatenAt: string;
  localDate: string;
  /** Minutos desde la medianoche de `localDate` en la zona del usuario. Lo comido de madrugada (antes de
   *  DAY_START_MINUTES) pertenece al día anterior y vale 1440 + minutos (01:30 → 1530). Mostrar con `% 1440`. */
  localMinutes: number;
  photoUrl: string | null;
  confidence: number | null;
  corrected: boolean;
  totals: Macros;
  extras: ExtrasTotals;
  items: MealItemDTO[];
}

/** Una comida que se repite («lo de siempre»). Sale del histórico: no hay tabla propia. */
export interface UsualMealDTO {
  /** La comida más reciente con esos alimentos: es la que se copia al repetir (`POST /api/meals/:id/repeat`). */
  mealId: string;
  name: string;
  /** Tipo más frecuente entre las veces que se ha comido. */
  type: MealType;
  /** Encaja con la franja horaria de ahora (van primero). */
  fitsNow: boolean;
  times: number;
  lastEatenAt: string;
  totals: Macros;
  items: { foodId: string; name: string; grams: number }[];
}

/** Ración habitual de un alimento para una persona: la mediana de lo que ha comido de él. */
export interface UsualPortionDTO {
  foodId: string;
  name: string;
  grams: number;
  /** Cuántos registros hay detrás de la mediana. */
  samples: number;
}

/** Punto de la línea temporal acumulada del día (uno por comida, ordenados). kcalFrom* reparte las kcal por macro. */
export interface TimelinePoint extends Macros {
  minutes: number;
  kcalFromProtein: number;
  kcalFromCarbs: number;
  kcalFromFat: number;
}

export interface DayDTO {
  date: string;
  goal: Macros;
  totals: Macros;
  extras: ExtrasTotals;
  /** Referencias diarias para leer los extras: mínimo de fibra y máximos de saturadas y sal. */
  extraRefs: ExtraRefs;
  meals: MealDTO[];
  timeline: TimelinePoint[];
  /** Ejercicio registrado ese día (kcal netas, músculos y sesiones). */
  exercise: DayExerciseDTO;
  /**
   * Objetivo DEL DÍA: el base (`goal`) con las kcal subidas en la mitad del ejercicio registrado. Los macros no cambian.
   * Es el que hay que pintar como objetivo de kcal de ese día; `goal` sigue siendo el objetivo base guardado.
   */
  goalAdjusted: Macros;
  /** Balance de energía: comido, basal, movimiento diario, ejercicio, gasto total y balance. */
  energy: EnergyDTO;
}

export interface DaySummaryDTO extends Macros {
  date: string;
  mealCount: number;
}

export interface WeightDTO {
  date: string;
  weightKg: number;
}

export interface LearningDTO {
  id: string;
  title: string;
  rule: string;
  evidence: string;
  confidence: number;
  status: 'PROPOSED' | 'ACCEPTED' | 'REJECTED';
  scope: 'FOOD' | 'PERSONAL';
  createdAt: string;
}

export type Sex = 'MALE' | 'FEMALE';
export type ActivityLevel = 'SEDENTARY' | 'LIGHT' | 'MODERATE' | 'HIGH' | 'VERY_HIGH';
/**
 * El nivel de actividad describe SOLO el día a día (trabajo, caminar), sin deporte: el deporte se suma con el
 * ejercicio registrado. Los valores guardados y sus factores no han cambiado; solo cómo se explican.
 */
export const ACTIVITY_LABEL: Record<ActivityLevel, string> = {
  SEDENTARY: 'Sentado casi todo el día (oficina, teletrabajo)',
  LIGHT: 'Algo de pie o caminando (recados, paseos cortos)',
  MODERATE: 'De pie o caminando buena parte del día',
  HIGH: 'Trabajo físico (reparto, almacén, hostelería)',
  VERY_HIGH: 'Trabajo físico muy duro (obra, campo)',
};
export const ACTIVITY_HELP = 'Cuenta solo tu día a día (trabajo, caminar), sin el deporte: el ejercicio se suma aparte con lo que registres.';
export type GoalType = 'LOSE' | 'MAINTAIN' | 'GAIN';

export interface ProfileDTO {
  heightCm: number | null;
  birthDate: string | null;
  age: number | null;
  sex: Sex | null;
  activityLevel: ActivityLevel | null;
  goalType: GoalType | null;
  restrictions: string | null;
  diet: string | null;
  notes: string | null;
  /** Último peso anotado (de WeightLog). */
  weightKg: number | null;
}

/** Objetivo calculado por código (Mifflin-St Jeor). Si faltan datos, `goal` es null y `missing` dice cuáles. */
export interface SuggestedGoalDTO {
  goal: Macros | null;
  bmr: number | null;
  tdee: number | null;
  missing: string[];
  explanation: string;
  /** Gramos de proteína por kilo usados en el cálculo y si se han subido por entrenar fuerza con regularidad. */
  proteinPerKg: number | null;
  strengthTraining: boolean;
}

/** Artefactos que el chat pinta como tarjetas interactivas. */
export type Artifact =
  | { type: 'meal'; mealId: string }
  | { type: 'workout'; workoutId: string }
  | { type: 'choices'; options: string[] }
  | { type: 'learning'; learningId: string };

export interface AgentStamp {
  agent: string;
  model: string;
}

export interface ChatMessageDTO {
  id: string;
  role: 'USER' | 'ASSISTANT';
  text: string;
  photoUrls: string[];
  artifacts: Artifact[];
  agents: AgentStamp[];
  /** Turno de agentes que produjo esta respuesta (para abrir su mapa en Monitor). */
  turnId: string | null;
  createdAt: string;
}

/** Eventos SSE de POST /api/chat. */
export type ChatStreamEvent =
  | { type: 'status'; agent: string; text: string }
  | { type: 'artifact'; artifact: Artifact }
  | { type: 'done'; message: ChatMessageDTO }
  | { type: 'error'; message: string };

export interface AgentRunDTO {
  id: string;
  turnId: string;
  agent: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  costUsd: number;
  latencyMs: number;
  status: 'OK' | 'ERROR';
  error: string | null;
  inputSummary: string | null;
  outputSummary: string | null;
  toolCalls: { name: string; ms: number; ok: boolean }[];
  traceUrl: string | null;
  createdAt: string;
  verdicts: { judgeModel: string; score: number; rationale: string; improvement: string | null; metaModel: string | null; metaAgrees: boolean | null; metaScore: number | null; metaRationale: string | null }[];
}

/** Monitor → Evaluaciones: notas de los jueces, su fiabilidad y las mejoras que proponen. */
export interface EvaluationsDTO {
  days: number;
  /** Una fila por agente evaluado (todos sus modelos juntos). */
  byAgent: {
    agent: string;
    runs: number;
    evaluated: number;
    avgScore: number | null;
    /** Nota media de la mitad más reciente del periodo frente a la más antigua: >0 mejora. */
    trend: number | null;
    low: number;
    metaReviewed: number;
    metaAgreement: number | null;
    lastImprovement: string | null;
  }[];
  verdicts: EvaluationDTO[];
  /** Precisión de gramos en fotos, medida con las correcciones de los usuarios (la verdad más fiable que hay). */
  portions: PortionAccuracyDTO;
}

export interface PortionAccuracyDTO {
  photoMeals: number;
  /** Comidas con foto en las que el usuario corrigió gramos. */
  corrected: number;
  /** En las corregidas: gramos reales / gramos estimados (1 = perfecto, 0,5 = estimó el doble). */
  realVsEstimated: number | null;
  /** Por semana (lunes, AAAA-MM-DD), la más antigua primero. */
  weeks: { week: string; photoMeals: number; corrected: number; realVsEstimated: number | null }[];
}

export interface EvaluationDTO {
  id: string;
  createdAt: string;
  turnId: string;
  agent: string;
  model: string;
  judgeModel: string;
  score: number;
  rationale: string;
  improvement: string | null;
  metaModel: string | null;
  metaAgrees: boolean | null;
  metaScore: number | null;
  metaRationale: string | null;
  /** Qué recibió el agente (recortado), para entender la nota sin abrir el turno. */
  input: string | null;
}

export interface EfficacyDTO {
  totals: { evaluated: number; avgScore: number | null; costUsd: number; runs: number; mealsLogged: number; mealsCorrected: number };
  /** Una fila por agente+modelo. */
  byAgentModel: { agent: string; model: string; runs: number; avgScore: number | null; avgCostUsd: number; avgLatencyMs: number }[];
  /** Fiabilidad de cada modelo juez según el meta-juez. */
  judges: { judgeModel: string; reviewed: number; agreement: number | null }[];
}

/** Tokens y dinero de un conjunto de ejecuciones. */
export interface UsageSlice {
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  runs: number;
}

/** Gasto en la API entre dos fechas, listo para desglosar por tiempo, modelo, agente y turno. */
export interface UsageDTO {
  from: string;
  to: string;
  /** 'hour' cuando el periodo es un solo día; entonces `key` es la hora ("00".."23"). Si no, la fecha. */
  bucket: 'day' | 'hour';
  totals: UsageSlice;
  turnCount: number;
  series: { key: string; byModel: Record<string, UsageSlice> }[];
  byModel: ({ model: string } & UsageSlice)[];
  byAgent: ({ agent: string; model: string } & UsageSlice)[];
  /** Turnos del periodo, del más reciente al más antiguo (máx. 100). */
  turns: ({ turnId: string; at: string; agents: string[] } & UsageSlice)[];
}
/** Un paso del mapa de un turno: el turno, un agente, una llamada al modelo, una herramienta o un juez. */
export type TurnStepKind = 'turn' | 'agent' | 'generation' | 'tool' | 'evaluator';
export interface TurnStepDTO {
  id: string;
  parentId: string | null;
  kind: TurnStepKind;
  name: string;
  model: string | null;
  input: string | null;
  output: string | null;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** Solo de este paso (en una llamada al modelo, su estimación con precios de lista). */
  costUsd: number;
  /** Milisegundos desde el inicio del turno. */
  startMs: number;
  durationMs: number;
  ok: boolean;
  /** En un juez o meta-juez: a qué agente evaluó. */
  target: string | null;
  /** Nota del juez sobre este agente; en un juez, la que puso; en un meta-juez, la que habría puesto él. */
  verdict: { score: number; rationale: string; judgeModel: string; metaAgrees: boolean | null; metaRationale: string | null } | null;
}

export interface TurnMapDTO {
  turnId: string;
  startedAt: string;
  userText: string | null;
  reply: string | null;
  /** 'steps': mapa completo. 'runs': turno antiguo, reconstruido solo con agentes y herramientas. */
  source: 'steps' | 'runs';
  /** Coste real del turno (el que da el SDK, repartido por agente). */
  costUsd: number;
  durationMs: number;
  steps: TurnStepDTO[];
  traceUrl: string | null;
}

export interface TurnListItemDTO {
  turnId: string;
  startedAt: string;
  userText: string | null;
  costUsd: number;
  durationMs: number;
  agents: string[];
  hasMap: boolean;
  ok: boolean;
}
