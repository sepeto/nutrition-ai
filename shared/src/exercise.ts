// Ejercicio: la lista cerrada de músculos y las formas de datos (ejercicio, sesión, rutina, resúmenes y balance de
// energía) que viajan entre API, web y herramientas de los agentes. Los números los calcula `services/`.

/** Lista cerrada de grupos musculares (ids en ascii). El orden es el del mapa: de arriba abajo, frente y espalda. */
export const MUSCLES = [
  'pecho', 'hombros', 'biceps', 'triceps', 'antebrazos', 'abdominales', 'dorsales', 'trapecio', 'lumbares',
  'gluteos', 'cuadriceps', 'isquios', 'aductores', 'gemelos', 'tibial', 'cuello',
] as const;
export type MuscleId = (typeof MUSCLES)[number];

export const MUSCLE_LABEL: Record<MuscleId, string> = {
  pecho: 'Pecho', hombros: 'Hombros', biceps: 'Bíceps', triceps: 'Tríceps', antebrazos: 'Antebrazos', abdominales: 'Abdominales',
  dorsales: 'Dorsales', trapecio: 'Trapecio', lumbares: 'Lumbares', gluteos: 'Glúteos', cuadriceps: 'Cuádriceps',
  isquios: 'Isquios', aductores: 'Aductores', gemelos: 'Gemelos', tibial: 'Tibial', cuello: 'Cuello',
};

/**
 * Partes dentro de un músculo (solo los que las tienen). Un ejercicio dice qué partes trabaja en `parts`; el que no
 * dice ninguna trabaja el músculo entero y solo cuenta en su total. El glúteo son sus tres músculos: mayor, medio y menor.
 */
export const MUSCLE_PARTS = {
  pecho: ['pecho.superior', 'pecho.medio', 'pecho.inferior'],
  hombros: ['hombros.anterior', 'hombros.lateral', 'hombros.posterior'],
  gluteos: ['gluteos.mayor', 'gluteos.medio', 'gluteos.menor'],
  cuello: ['cuello.delante', 'cuello.lados', 'cuello.detras'],
  abdominales: ['abdominales.superior', 'abdominales.inferior', 'abdominales.oblicuos', 'abdominales.profundo'],
  trapecio: ['trapecio.superior', 'trapecio.medio', 'trapecio.inferior'],
  cuadriceps: ['cuadriceps.lateral', 'cuadriceps.recto', 'cuadriceps.interno'],
} as const satisfies Partial<Record<MuscleId, readonly string[]>>;
export type MusclePartId = (typeof MUSCLE_PARTS)[keyof typeof MUSCLE_PARTS][number];
export const MUSCLE_PART_IDS = Object.values(MUSCLE_PARTS).flat() as MusclePartId[];
/** Nombres llanos, de una palabra (caben en el dibujo): «delante» y no «anterior»; en glúteos, los de sus tres músculos. */
export const MUSCLE_PART_LABEL: Record<MusclePartId, string> = {
  'pecho.superior': 'Superior', 'pecho.medio': 'Medio', 'pecho.inferior': 'Inferior',
  'hombros.anterior': 'Delante', 'hombros.lateral': 'Lado', 'hombros.posterior': 'Detrás',
  'gluteos.mayor': 'Mayor', 'gluteos.medio': 'Medio', 'gluteos.menor': 'Menor',
  'cuello.delante': 'Delante', 'cuello.lados': 'Lados', 'cuello.detras': 'Detrás',
  'abdominales.superior': 'Superior', 'abdominales.inferior': 'Inferior', 'abdominales.oblicuos': 'Oblicuos', 'abdominales.profundo': 'Core',
  'trapecio.superior': 'Superior', 'trapecio.medio': 'Medio', 'trapecio.inferior': 'Inferior',
  'cuadriceps.lateral': 'Lateral', 'cuadriceps.recto': 'Central', 'cuadriceps.interno': 'Interna',
};
/** Partes de un músculo, o lista vacía si no se divide. */
export const partsOf = (muscle: MuscleId): readonly MusclePartId[] => (MUSCLE_PARTS as Partial<Record<MuscleId, readonly MusclePartId[]>>)[muscle] ?? [];
/** Músculo al que pertenece una parte («pecho.superior» → «pecho»). */
export const muscleOfPart = (part: MusclePartId): MuscleId => part.slice(0, part.indexOf('.')) as MuscleId;

/** CARDIO se mide en minutos; STRENGTH en series × repeticiones. */
export type ExerciseKind = 'CARDIO' | 'STRENGTH';
export const EXERCISE_EQUIPMENT = ['NONE', 'DUMBBELLS', 'GYM', 'OTHER'] as const;
export type ExerciseEquipment = (typeof EXERCISE_EQUIPMENT)[number];
export const EQUIPMENT_LABEL: Record<ExerciseEquipment, string> = { NONE: 'Peso corporal', DUMBBELLS: 'Mancuernas', GYM: 'Gimnasio', OTHER: 'Otro material' };

/**
 * Movimientos con animación propia (`MoveAnimation` en la web). La clave se deduce del nombre del ejercicio: no hay
 * columna en la base de datos. Un ejercicio sin clave no enseña animación (solo sus músculos). Dominada, remo, puente
 * de glúteo y abdominal se retiraron: de perfil y con una figura de palo no se entendían. Mejor 7 buenas que 11 torpes.
 */
export const MOVE_ANIMATIONS = [
  'pushup', 'squat', 'plank', 'lunge', 'press', 'curl', 'boxing',
  'goblet', 'backsquat', 'thruster', 'jumpsquat', 'bulgarian', 'benchpress', 'dbbench', 'pullup', 'sideplank', 'superman', 'jumprope', 'highknees',
] as const;
export type MoveAnimationId = (typeof MOVE_ANIMATIONS)[number];

/** Nombre normalizado (minúsculas, sin tildes) → animación. Solo ejercicios cuyo gesto ES el de la animación. */
const ANIMATION_BY_NAME: Record<string, MoveAnimationId> = {
  flexiones: 'pushup', sentadillas: 'squat', plancha: 'plank', zancadas: 'lunge',
  'press de hombros con mancuernas': 'press', 'curl de biceps con mancuernas': 'curl',
  'boxeo con saco': 'boxing', 'boxeo sparring': 'boxing',
  // De perfil la sentadilla sumo se ve igual que la normal: comparte animación.
  'sentadilla goblet': 'goblet', 'sentadilla con barra': 'backsquat', 'sentadilla sumo': 'squat', 'sentadilla bulgara': 'bulgarian',
  'sentadilla con salto': 'jumpsquat', 'sentadilla con press (thruster)': 'thruster',
  'press de banca': 'benchpress', 'press de pecho con mancuernas': 'dbbench',
  dominadas: 'pullup', 'plancha lateral': 'sideplank', superman: 'superman', comba: 'jumprope', hiit: 'highknees',
};

/** Animación de un ejercicio por su nombre, o null si no tiene. */
export function animationFor(name: string): MoveAnimationId | null {
  const key = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  return ANIMATION_BY_NAME[key] ?? null;
}

/** Cuánto se ha trabajado un músculo en un periodo. Lo calcula `services/exercise.ts` (`muscleLoads`). */
export interface MuscleLoadDTO {
  muscle: MuscleId;
  label: string;
  /** Series: 1 por serie al músculo principal y 0,5 al de apoyo. */
  sets: number;
  /** Minutos de cardio que lo implican: enteros si es principal y la mitad si es de apoyo. */
  cardioMinutes: number;
  /** Intensidad para pintar el mapa: 0 = nada, 1 = poco, 2 = medio, 3 = mucho. */
  level: MuscleLevel;
}

/** Nivel de intensidad de un músculo: 0 sin trabajar · 1 poco · 2 medio · 3 muy trabajado. Lo calcula el backend. */
export type MuscleLevel = 0 | 1 | 2 | 3;
/** Nivel por músculo: el contrato que pinta el cuerpo (2D o 3D), igual para Hoy, Semana y la vista previa. */
export type MuscleLevels = Partial<Record<MuscleId, MuscleLevel>>;

/** Cómo se reparte un músculo entre sus partes en un ejercicio: tanto por ciento de cada una (suman 100). */
export interface PartShareDTO { part: MusclePartId; label: string; share: number }
/**
 * Cuánto trabaja un músculo en UN ejercicio, comparado con el que más trabaja en él (`share`, 0-100; el principal
 * es 100) y su nivel para pintarlo (3 mucho · 2 bastante · 1 algo). No es carga acumulada: es el reparto del esfuerzo.
 */
export interface ExerciseFocusDTO { muscle: MuscleId; label: string; share: number; level: 1 | 2 | 3; parts: PartShareDTO[] }

export interface ExerciseDTO {
  id: string;
  name: string;
  kind: ExerciseKind;
  /** Intensidad (1 MET = reposo). Orientativa. */
  met: number;
  /** Segundos por repetición (3 por defecto; en isométricos las «reps» son segundos → 1). */
  secondsPerRep: number;
  primaryMuscles: MuscleId[];
  secondaryMuscles: MuscleId[];
  equipment: ExerciseEquipment;
  videoUrl: string | null;
  /** Partes concretas que trabaja dentro de sus músculos (`MUSCLE_PARTS`); vacío = el músculo entero. */
  parts: MusclePartId[];
  /** Es un estiramiento: se apunta en series × segundos, suma sus pocas kcal y NO suma carga (series, color ni «última vez»). */
  stretch: boolean;
  /** Es un calentamiento (movilidad suave antes de entrenar). Siempre va con `stretch`: tampoco suma carga. */
  warmup: boolean;
  /** «Cómo se hace», en pasos cortos (hoy, los estiramientos y calentamientos del catálogo). Vacío si no hay. */
  howTo: string[];
  /** Qué músculos trabaja y cuánto cada uno, del que más al que menos, con el reparto entre sus partes. Lo calcula `services`. */
  focus: ExerciseFocusDTO[];
  /** Clave de la animación propia del movimiento («Cómo se hace»), o null si no tiene. */
  animation: MoveAnimationId | null;
  /** ESTIMATED = lo propuso un agente (nombre, tipo, MET y músculos), sin contrastar. */
  source: 'CATALOG' | 'ESTIMATED';
}

/** Cantidad de un ejercicio: `minutes`, o bien `sets` × `reps`. `weightKg` es la carga (no entra en las kcal). */
export interface ExerciseAmount {
  minutes: number | null;
  sets: number | null;
  reps: number | null;
  weightKg: number | null;
}

export interface WorkoutEntryDTO extends ExerciseAmount {
  id: string;
  exercise: ExerciseDTO;
  /** kcal NETAS (por encima del reposo), calculadas al guardar. */
  kcal: number;
}

/** Una sesión de ejercicio hecha. ROUTINE = rutina del día confirmada con un toque, sin LLM. */
export interface WorkoutDTO {
  id: string;
  source: 'TEXT' | 'ROUTINE' | 'MANUAL';
  performedAt: string;
  localDate: string;
  note: string | null;
  /** Suma de las kcal netas de sus entradas. */
  kcal: number;
  /** Peso corporal usado en el cálculo; `weightAssumed` = no había peso anotado y se usaron 70 kg. */
  bodyWeightKg: number;
  weightAssumed: boolean;
  entries: WorkoutEntryDTO[];
}

/** El ejercicio de un día: kcal netas, músculos trabajados (los de apoyo no repiten los principales) y sesiones. */
export interface DayExerciseDTO {
  date: string;
  kcal: number;
  /** Alguna sesión del día se calculó con el peso supuesto (70 kg). */
  weightAssumed: boolean;
  primaryMuscles: MuscleId[];
  secondaryMuscles: MuscleId[];
  /** Todos los músculos, en el orden de MUSCLES, con sus series, minutos de cardio y nivel del día. */
  muscles: MuscleLoadDTO[];
  /** Lo mismo que `muscles[].level`, por id de músculo: lo que pinta el cuerpo. */
  levels: MuscleLevels;
  workouts: WorkoutDTO[];
}

export interface RoutineItemDTO extends ExerciseAmount {
  id: string;
  /** 1 = lunes … 7 = domingo. */
  weekday: number;
  exercise: ExerciseDTO;
}

export interface RoutineDTO {
  id: string;
  name: string;
  updatedAt: string;
  /** Ordenados por día de la semana y, dentro del día, por su orden. */
  items: RoutineItemDTO[];
}

/** Lo que toca hoy según la rutina y qué parte está ya hecha. Sin rutina: `routineName` null e `items` vacío. */
export interface RoutineTodayDTO {
  date: string;
  /** 1 = lunes … 7 = domingo. */
  weekday: number;
  routineName: string | null;
  /** `done`: ese ejercicio ya está en alguna sesión del día. `estimatedKcal`: lo que sumaría con el peso actual. */
  items: (RoutineItemDTO & { done: boolean; estimatedKcal: number })[];
  /** Sesión creada al confirmar la rutina de hoy, si ya se confirmó. */
  workoutId: string | null;
}

/** Respuesta de `GET /api/exercise/day`: el día de ejercicio más lo que toca según la rutina. */
export interface ExerciseDayDTO extends DayExerciseDTO {
  routine: RoutineTodayDTO;
  /** Peso corporal con el que se calcularía HOY una sesión nueva; `assumed` = no hay ninguno anotado (70 kg). */
  bodyWeight: { kg: number; assumed: boolean };
}

/** Respuesta de `POST /api/exercise/preview`: lo que saldría de unas entradas, SIN guardar nada. */
export interface ExercisePreviewDTO {
  /** En el mismo orden que la petición. */
  entries: (ExerciseAmount & { exercise: ExerciseDTO; kcal: number })[];
  kcal: number;
  bodyWeightKg: number;
  weightAssumed: boolean;
  primaryMuscles: MuscleId[];
  secondaryMuscles: MuscleId[];
  muscles: MuscleLoadDTO[];
  levels: MuscleLevels;
  /** Cuánto trabaja cada músculo en lo que se está apuntando (el reparto del esfuerzo, no la carga acumulada). */
  focus: MuscleLevels;
}

/** Un ejercicio que la persona ya ha hecho (últimos 90 días): cuántas veces y la última cantidad, para proponerla. */
export interface RecentExerciseDTO {
  exercise: ExerciseDTO;
  times: number;
  lastDate: string;
  last: ExerciseAmount;
}

/** Por qué se sugiere un ejercicio para un músculo: ya lo hace esa persona, o solo porque lo trabaja de principal. */
export type MuscleSuggestionReason = 'usual' | 'primary';

export interface MuscleSuggestionDTO {
  exercise: ExerciseDTO;
  reason: MuscleSuggestionReason;
  /** Última cantidad que hizo esa persona (90 días), para añadirlo de un toque; null si no lo ha hecho. */
  last: ExerciseAmount | null;
}

/**
 * Respuesta de `GET /api/exercise/muscle/:muscle`: lo que se enseña al tocar un músculo. El orden de `suggestions` lo
 * decide `services/exercise.ts` (`rankForMuscle`): lo que sueles hacer, el material que usas, con animación.
 */
/** Carga de una parte de un músculo en los últimos 7 días (mismas reglas que el músculo: 1 por serie de principal, 0,5 de apoyo). */
export interface MusclePartLoadDTO {
  part: MusclePartId;
  label: string;
  sets: number;
  level: MuscleLevel;
}

export interface MuscleFocusDTO {
  muscle: MuscleId;
  label: string;
  /** Sus partes con las series de los últimos 7 días; vacío si el músculo no se divide. */
  parts: MusclePartLoadDTO[];
  /** Estiramientos de ese músculo, en el mismo orden que las sugerencias (lo que sueles hacer primero). */
  stretches: MuscleSuggestionDTO[];
  /** Calentamientos de ese músculo, igual ordenados. */
  warmups: MuscleSuggestionDTO[];
  /** Último día en que se trabajó (de principal o de apoyo) y cuántos días hace; null si nunca. */
  lastDate: string | null;
  daysSince: number | null;
  /** TODOS los ejercicios del catálogo que lo trabajan como principal (sin estiramientos), del más al menos interesante. */
  suggestions: MuscleSuggestionDTO[];
  /** Para cada parte, los ids de `suggestions` que la trabajan, del que más la trabaja al que menos (lo que ya haces, delante). */
  partOrder: Partial<Record<MusclePartId, string[]>>;
}

/**
 * Reparto de un periodo por grupo muscular. Por defecto los últimos 7 días; el periodo se elige con `LoadPeriod`
 * (7 días, semana natural, 30 días o mes natural) y los niveles y la zona de referencia se escalan a su duración.
 */
export interface WeeklyExerciseDTO {
  from: string;
  to: string;
  /** Periodo pedido y días que abarca (de `from` a `to`, incluidos). */
  period: '7d' | 'week' | '30d' | 'month';
  days: number;
  sessions: number;
  /** kcal netas de la semana. */
  kcal: number;
  /** Minutos de los ejercicios de tipo CARDIO (aparte de las series). */
  cardioMinutes: number;
  /** Todos los músculos, en el orden de MUSCLES. Series: 1 por serie al músculo principal y 0,5 al de apoyo. */
  muscles: MuscleLoadDTO[];
  /** Nivel de la semana por id de músculo (lo mismo que `muscles[].level`): lo que pinta el cuerpo. */
  levels: MuscleLevels;
  /** El músculo con menos series de la semana; null si no hubo ninguna serie (no hay con qué comparar). */
  leastWorked: MuscleId | null;
  /** Zona orientativa de series por músculo PARA ESTE PERIODO (10-20 a la semana, escalada), para pintar la franja. */
  setsReference: { min: number; max: number };
  /** Series por músculo en el periodo anterior equivalente (para ver si subes o bajas). */
  previousSets: Partial<Record<MuscleId, number>>;
  previousFrom: string;
  previousTo: string;
}

/**
 * Balance de energía del día, en kcal. Gasto total = basal + movimiento diario + ejercicio; balance = comido − gasto
 * (negativo = déficit). Si la ficha está incompleta, lo que no se puede calcular va a `null` y `missing` dice qué falta.
 */
export interface EnergyDTO {
  eatenKcal: number;
  /** Metabolismo basal (Mifflin-St Jeor). */
  bmrKcal: number | null;
  /** Movimiento del día a día sin deporte: basal × (factor de actividad − 1). */
  dailyMovementKcal: number | null;
  /** kcal netas del ejercicio registrado ese día. */
  exerciseKcal: number;
  totalExpenditureKcal: number | null;
  balanceKcal: number | null;
  missing: string[];
}
