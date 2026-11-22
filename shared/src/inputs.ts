// Esquemas de ENTRADA validados con zod. Los usan tanto la API HTTP como las herramientas de los agentes:
// un mismo contrato para humanos y para LLM.
import { z } from 'zod';

const per100 = z.object({
  kcal: z.number().min(0).max(900),
  proteinG: z.number().min(0).max(100),
  carbsG: z.number().min(0).max(100),
  fatG: z.number().min(0).max(100),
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
  type: z.enum(MEAL_TYPES).default('OTHER'),
  source: z.enum(['PHOTO', 'TEXT', 'MANUAL']).default('TEXT'),
  /** ISO 8601. Si falta, ahora. */
  eatenAt: z.string().datetime({ offset: true }).optional(),
  photoPath: z.string().optional(),
  confidence: z.number().min(0).max(1).optional(),
  items: z.array(MealItemInputSchema).min(1).max(30),
  clientRequestId: z.string().optional(),
});
export type LogMealInput = z.input<typeof LogMealInputSchema>;

export const GoalInputSchema = z.object({
  kcal: z.number().int().min(800).max(6000),
  proteinG: z.number().int().min(0).max(500),
  carbsG: z.number().int().min(0).max(1000),
  fatG: z.number().int().min(0).max(400),
});

export const LearningProposalSchema = z.object({
  title: z.string().min(3).max(120),
  rule: z.string().min(10).max(600),
  evidence: z.string().min(5).max(600),
  confidence: z.number().min(0).max(1),
});
export type LearningProposal = z.infer<typeof LearningProposalSchema>;

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const DateSchema = z.string().regex(DATE_RE, 'Fecha en formato AAAA-MM-DD');
