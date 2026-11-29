// Asistente de rutinas: las respuestas de la entrevista (objetivo, días, sitio, tiempo, nivel y músculos a reforzar) y
// la propuesta de semana que devuelve `services/routinePlanner.ts`. Reglas fijas: no interviene ningún modelo.
import { z } from 'zod';
import { MUSCLES, type ExerciseAmount, type ExerciseDTO, type MuscleId, type MuscleLevels, type MuscleLoadDTO } from './exercise';

export const PLAN_GOALS = ['muscle', 'fat', 'health'] as const;
export type PlanGoal = (typeof PLAN_GOALS)[number];
export const PLAN_GOAL_LABEL: Record<PlanGoal, string> = { muscle: 'Ganar fuerza y músculo', fat: 'Perder grasa', health: 'Estar en forma' };

export const PLAN_PLACES = ['home', 'dumbbells', 'gym'] as const;
export type PlanPlace = (typeof PLAN_PLACES)[number];
export const PLAN_PLACE_LABEL: Record<PlanPlace, string> = { home: 'En casa, sin material', dumbbells: 'En casa, con mancuernas', gym: 'En el gimnasio' };

export const PLAN_LEVELS = ['beginner', 'mid', 'advanced'] as const;
export type PlanLevel = (typeof PLAN_LEVELS)[number];
export const PLAN_LEVEL_LABEL: Record<PlanLevel, string> = { beginner: 'Estoy empezando', mid: 'Entreno a veces', advanced: 'Llevo tiempo entrenando' };

/** Minutos por sesión entre los que se elige. */
export const PLAN_MINUTES = [20, 40, 60] as const;
export type PlanMinutes = (typeof PLAN_MINUTES)[number];

/** Semanas de vigencia que ofrece la web; «sin fecha de fin» es `null`. */
export const ROUTINE_WEEKS = [1, 2, 4, 8] as const;
export const ROUTINE_WEEKS_MAX = 12;

/** `POST /api/exercise/routine/plan`: las respuestas de la entrevista. `weekdays`: 1 = lunes … 7 = domingo. */
export const RoutinePlanInputSchema = z.object({
  goal: z.enum(PLAN_GOALS),
  place: z.enum(PLAN_PLACES),
  level: z.enum(PLAN_LEVELS),
  minutes: z.union([z.literal(20), z.literal(40), z.literal(60)]),
  weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7).refine((d) => new Set(d).size === d.length, { message: 'Los días no se repiten' }),
  /** Músculos a los que dar prioridad (como mucho tres). */
  focus: z.array(z.enum(MUSCLES)).max(3).default([]),
});
export type RoutinePlanInput = z.input<typeof RoutinePlanInputSchema>;

/** Un ejercicio con la cantidad que se propone para él. */
export interface PlannedExerciseDTO extends ExerciseAmount { exercise: ExerciseDTO }

export interface RoutinePlanItemDTO extends PlannedExerciseDTO {
  /** kcal netas estimadas con el peso actual. */
  kcal: number;
  /** Otros ejercicios para el mismo hueco (mismo músculo y material), con su cantidad: «cambiar por otro». */
  alternatives: PlannedExerciseDTO[];
}

export interface RoutinePlanDayDTO {
  /** 1 = lunes … 7 = domingo. */
  weekday: number;
  /** «Cuerpo entero», «Torso», «Pierna», «Empuje», «Tirón». */
  title: string;
  kcal: number;
  /** Nivel por músculo de ESE día (umbrales de día), para la miniatura. */
  levels: MuscleLevels;
  items: RoutinePlanItemDTO[];
}

/** La semana propuesta: solo los días con entrenamiento, y el resumen de la semana entera. */
export interface RoutinePlanDTO {
  name: string;
  days: RoutinePlanDayDTO[];
  week: {
    sessions: number;
    kcal: number;
    cardioMinutes: number;
    /** Series por músculo de la semana y su nivel (umbrales de semana). */
    muscles: MuscleLoadDTO[];
    levels: MuscleLevels;
    setsReference: { min: number; max: number };
  };
  /** Explicaciones y sugerencias en frases cortas (por qué este reparto, qué se queda corto). */
  notes: string[];
}

export type { MuscleId };
