// Ejercicio: la lista cerrada de músculos y las formas de datos (ejercicio, sesión, rutina, resúmenes y balance de
// energía) que viajan entre API, web y herramientas de los agentes. Los números los calcula `services/`.

/** Lista cerrada de grupos musculares (ids en ascii). El orden es el del mapa: de arriba abajo, frente y espalda. */
export const MUSCLES = [
  'pecho', 'hombros', 'biceps', 'triceps', 'antebrazos', 'abdominales', 'dorsales', 'trapecio', 'lumbares',
  'gluteos', 'cuadriceps', 'isquios', 'gemelos',
] as const;
export type MuscleId = (typeof MUSCLES)[number];

export const MUSCLE_LABEL: Record<MuscleId, string> = {
  pecho: 'Pecho', hombros: 'Hombros', biceps: 'Bíceps', triceps: 'Tríceps', antebrazos: 'Antebrazos', abdominales: 'Abdominales',
  dorsales: 'Dorsales', trapecio: 'Trapecio', lumbares: 'Lumbares', gluteos: 'Glúteos', cuadriceps: 'Cuádriceps',
  isquios: 'Isquios', gemelos: 'Gemelos',
};

/** CARDIO se mide en minutos; STRENGTH en series × repeticiones. */
export type ExerciseKind = 'CARDIO' | 'STRENGTH';
export const EXERCISE_EQUIPMENT = ['NONE', 'DUMBBELLS', 'GYM', 'OTHER'] as const;
export type ExerciseEquipment = (typeof EXERCISE_EQUIPMENT)[number];
export const EQUIPMENT_LABEL: Record<ExerciseEquipment, string> = { NONE: 'Peso corporal', DUMBBELLS: 'Mancuernas', GYM: 'Gimnasio', OTHER: 'Otro material' };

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
}

/** Reparto de los últimos 7 días por grupo muscular. */
export interface WeeklyExerciseDTO {
  from: string;
  to: string;
  sessions: number;
  /** kcal netas de la semana. */
  kcal: number;
  /** Minutos de los ejercicios de tipo CARDIO (aparte de las series). */
  cardioMinutes: number;
  /** Los 13 músculos, en el orden de MUSCLES. Series: 1 por serie al músculo principal y 0,5 al de apoyo. */
  muscles: { muscle: MuscleId; label: string; sets: number }[];
  /** El músculo con menos series de la semana; null si no hubo ninguna serie (no hay con qué comparar). */
  leastWorked: MuscleId | null;
  /** Zona orientativa de series semanales por músculo, para pintar la franja. */
  setsReference: { min: number; max: number };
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
