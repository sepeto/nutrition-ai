// Esquemas de ENTRADA validados con zod. Los usan tanto la API HTTP como las herramientas de los agentes:
// un mismo contrato para humanos y para LLM.
import { z } from 'zod';
import { EXERCISE_EQUIPMENT, MUSCLES } from './exercise';

const per100 = z.object({
  kcal: z.number().min(0).max(900),
  proteinG: z.number().min(0).max(100),
  carbsG: z.number().min(0).max(100),
  fatG: z.number().min(0).max(100),
  // Opcionales: si no se saben, no se mandan (nunca 0 por defecto).
  fiberG: z.number().min(0).max(100).nullish(),
  sugarsG: z.number().min(0).max(100).nullish(),
  satFatG: z.number().min(0).max(100).nullish(),
  saltG: z.number().min(0).max(100).nullish(),
  // Graduación en % vol de las bebidas con alcohol: explica las kcal que no salen de los macros.
  alcoholVol: z.number().min(0).max(80).nullish(),
});

/** Un ingrediente: o referencia un alimento del catálogo (foodId) o trae nombre + valores estimados por 100 g. */
export const MealItemInputSchema = z
  .object({
    foodId: z.string().optional(),
    name: z.string().min(1).max(120).optional(),
    grams: z.number().positive().max(5000),
    confidence: z.number().min(0).max(1).optional(),
    estimatedPer100: per100.optional(),
  })
  .refine((i) => i.foodId || (i.name && i.estimatedPer100), {
    message: 'Cada ingrediente necesita foodId, o bien name + estimatedPer100',
  });
export type MealItemInput = z.infer<typeof MealItemInputSchema>;

export const MEAL_TYPES = ['BREAKFAST', 'LUNCH', 'SNACK', 'DINNER', 'OTHER'] as const;

export const LogMealInputSchema = z.object({
  name: z.string().min(1).max(120),
  /** Sin tipo (u OTHER), lo pone el servidor según la hora. */
  type: z.enum(MEAL_TYPES).default('OTHER'),
  source: z.enum(['PHOTO', 'TEXT', 'MANUAL', 'REPEAT']).default('TEXT'),
  /** ISO 8601. Si falta, ahora. */
  eatenAt: z.string().datetime({ offset: true }).optional(),
  photoPath: z.string().optional(),
  confidence: z.number().min(0).max(1).optional(),
  items: z.array(MealItemInputSchema).min(1).max(30),
  clientRequestId: z.string().optional(),
});
export type LogMealInput = z.input<typeof LogMealInputSchema>;

/** «Lo de siempre»: el id lo genera la web por cada toque, para que un reintento no duplique la comida. */
export const RepeatMealInputSchema = z.object({ clientRequestId: z.string().min(8).max(80) });

export const GoalInputSchema = z.object({
  kcal: z.number().int().min(800).max(6000),
  proteinG: z.number().int().min(0).max(500),
  carbsG: z.number().int().min(0).max(1000),
  fatG: z.number().int().min(0).max(400),
});

export const LearningProposalSchema = z.object({
  /** FOOD = sobre un alimento o plato, se comparte con todos · PERSONAL = hábito o gusto de este usuario. */
  scope: z.enum(['FOOD', 'PERSONAL']).default('PERSONAL'),
  title: z.string().min(3).max(120),
  rule: z.string().min(10).max(600),
  evidence: z.string().min(5).max(600),
  confidence: z.number().min(0).max(1),
});
export type LearningProposal = z.input<typeof LearningProposalSchema>;

/** Ficha del usuario. Todo opcional; `null` borra un campo. El peso no va aquí (se anota con log_weight). */
export const ProfileInputSchema = z.object({
  heightCm: z.number().int().min(100).max(250).nullable().optional(),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha en formato AAAA-MM-DD').nullable().optional(),
  sex: z.enum(['MALE', 'FEMALE']).nullable().optional(),
  activityLevel: z.enum(['SEDENTARY', 'LIGHT', 'MODERATE', 'HIGH', 'VERY_HIGH']).nullable().optional(),
  goalType: z.enum(['LOSE', 'MAINTAIN', 'GAIN']).nullable().optional(),
  restrictions: z.string().max(500).nullable().optional(),
  diet: z.string().max(200).nullable().optional(),
  notes: z.string().max(1500).nullable().optional(),
});
export type ProfileInput = z.input<typeof ProfileInputSchema>;

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** ¿Existe ese día en el calendario? («2026-02-31» y «2026-13-45» tienen el formato pero no existen.) */
export const isRealDate = (date: string): boolean => {
  const t = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === date;
};
/** Fecha AAAA-MM-DD que además existe. Si el formato ya falla, solo se da ese mensaje. */
export const DateSchema = z.string().regex(DATE_RE, 'Fecha en formato AAAA-MM-DD')
  .refine((d) => !DATE_RE.test(d) || isRealDate(d), { message: 'Esa fecha no existe en el calendario' });

// ───────────── Ejercicio ─────────────

export const MuscleSchema = z.enum(MUSCLES);

/** Lo que aporta el modelo de un ejercicio que no está en el catálogo. El MET se acota después a 1,5-16. */
export const ExerciseEstimateSchema = z.object({
  kind: z.enum(['CARDIO', 'STRENGTH']),
  met: z.number().positive(),
  primaryMuscles: z.array(MuscleSchema).max(6).default([]),
  secondaryMuscles: z.array(MuscleSchema).max(8).default([]),
  /** Segundos por repetición; 1 en isométricos (las «reps» son segundos). Por defecto 3. */
  secondsPerRep: z.number().min(0.5).max(10).optional(),
  equipment: z.enum(EXERCISE_EQUIPMENT).optional(),
  /** Es un estiramiento: suma kcal pero no carga (series, color, día de fuerza). */
  stretch: z.boolean().optional(),
});
export type ExerciseEstimate = z.input<typeof ExerciseEstimateSchema>;

/** Topes gruesos de una cantidad. El fino (duración equivalente ≤ 8 h por ejercicio y ≤ 12 h por sesión) está en `services/exercise.ts`. */
export const AMOUNT_LIMITS = { minutes: 480, sets: 30, reps: 300 } as const;
const amountShape = {
  minutes: z.number().positive().max(AMOUNT_LIMITS.minutes, `Como mucho ${AMOUNT_LIMITS.minutes} minutos (8 h) por ejercicio`).nullish(),
  sets: z.number().int().positive().max(AMOUNT_LIMITS.sets, `Como mucho ${AMOUNT_LIMITS.sets} series por ejercicio`).nullish(),
  reps: z.number().int().positive().max(AMOUNT_LIMITS.reps, `Como mucho ${AMOUNT_LIMITS.reps} repeticiones por serie`).nullish(),
  /** Carga en kg (mancuerna, barra). Opcional. */
  weightKg: z.number().min(0).max(500).nullish(),
};
/** Un ejercicio se cuenta en minutos O en series × repeticiones, nunca las dos cosas ni ninguna. */
export const isValidAmount = (a: { minutes?: number | null; sets?: number | null; reps?: number | null }) =>
  a.minutes != null ? a.sets == null && a.reps == null : a.sets != null && a.reps != null;
const AMOUNT_MESSAGE = 'Indica minutos, o bien series y repeticiones (no las dos cosas)';

const exerciseRefShape = {
  exerciseId: z.string().optional(),
  name: z.string().min(2).max(120).optional(),
  estimate: ExerciseEstimateSchema.optional(),
};
const hasExerciseRef = (e: { exerciseId?: string; name?: string; estimate?: unknown }) => Boolean(e.exerciseId || (e.name && e.estimate));
const REF_MESSAGE = 'Cada ejercicio necesita exerciseId, o bien name + estimate';

/** Una entrada de sesión: ejercicio del catálogo (exerciseId) o nombre + estimación, y su cantidad. */
export const WorkoutEntryInputSchema = z.object({ ...exerciseRefShape, ...amountShape })
  .refine(hasExerciseRef, { message: REF_MESSAGE })
  .refine(isValidAmount, { message: AMOUNT_MESSAGE });
export type WorkoutEntryInput = z.input<typeof WorkoutEntryInputSchema>;

export const LogWorkoutInputSchema = z.object({
  source: z.enum(['TEXT', 'ROUTINE', 'MANUAL']).default('TEXT'),
  /** ISO 8601. Si falta, ahora. */
  performedAt: z.string().datetime({ offset: true }).optional(),
  note: z.string().max(300).optional(),
  entries: z.array(WorkoutEntryInputSchema).min(1).max(30),
  clientRequestId: z.string().optional(),
});
export type LogWorkoutInput = z.input<typeof LogWorkoutInputSchema>;

/** Una entrada elegida en la web: siempre un ejercicio del catálogo (por id) y su cantidad. */
export const CatalogEntryInputSchema = z.object({ exerciseId: z.string().min(1), ...amountShape })
  .refine(isValidAmount, { message: AMOUNT_MESSAGE });
export type CatalogEntryInput = z.input<typeof CatalogEntryInputSchema>;

/**
 * `POST /api/exercise/preview`: entradas a calcular sin guardar (puede ir vacío: todo a cero). Con `workoutId` (al añadir
 * a una sesión que ya existe) las kcal salen con el peso de ESA sesión, que es con el que se guardarán.
 */
export const ExercisePreviewInputSchema = z.object({ entries: z.array(CatalogEntryInputSchema).max(30), workoutId: z.string().min(1).max(60).optional() });
export type ExercisePreviewInput = z.input<typeof ExercisePreviewInputSchema>;

/** `POST /api/exercise/workouts`: sesión apuntada a mano. `date`: hoy si falta; como mucho 6 días atrás, nunca futuro. */
export const ManualWorkoutInputSchema = z.object({
  entries: z.array(CatalogEntryInputSchema).min(1).max(30),
  date: DateSchema.optional(),
  note: z.string().max(300).optional(),
  clientRequestId: z.string().min(1).max(120).optional(),
});
export type ManualWorkoutInput = z.input<typeof ManualWorkoutInputSchema>;

/** Corrección de una entrada: solo lo que cambia. Dar minutos borra series/reps y al revés. `weightKg: null` quita la carga. */
export const UpdateWorkoutEntryInputSchema = z.object(amountShape)
  .refine((a) => Object.values(a).some((v) => v !== undefined), { message: 'No hay nada que cambiar' });
export type UpdateWorkoutEntryInput = z.input<typeof UpdateWorkoutEntryInputSchema>;

export const RoutineItemInputSchema = z.object({ weekday: z.number().int().min(1).max(7), ...exerciseRefShape, ...amountShape })
  .refine(hasExerciseRef, { message: REF_MESSAGE })
  .refine(isValidAmount, { message: AMOUNT_MESSAGE });

/** La rutina se guarda entera: reemplaza a la anterior. `weekday`: 1 = lunes … 7 = domingo. */
export const RoutineInputSchema = z.object({
  name: z.string().min(1).max(80),
  items: z.array(RoutineItemInputSchema).max(80),
  /**
   * Vigencia: semanas que dura contando la semana en curso (1 = solo esta semana); `null` = sin fecha de fin.
   * Si falta, se conserva la que tuviera la rutina (una nueva nace sin fecha de fin).
   */
  weeks: z.number().int().min(1).max(12).nullable().optional(),
});
export type RoutineInput = z.input<typeof RoutineInputSchema>;
