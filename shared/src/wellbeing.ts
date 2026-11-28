// Suplementos, sueño, avisos del móvil y resumen de entrenamiento para el coach: listas cerradas, formas de datos y
// esquemas de entrada. Los números los calcula `services/` (wellbeing.ts, reminders.ts, training.ts).
import { z } from 'zod';
import type { MuscleId, MuscleLevel } from './exercise';

// ───────────── Suplementos ─────────────

/** Lista cerrada de suplementos que se pueden marcar. La proteína en polvo NO está: es comida y se registra como alimento. */
export const SUPPLEMENTS = ['creatina', 'omega3', 'vitamina_d', 'magnesio', 'multivitaminico', 'cafeina'] as const;
export type SupplementId = (typeof SUPPLEMENTS)[number];
export const SUPPLEMENT_LABEL: Record<SupplementId, string> = {
  creatina: 'Creatina', omega3: 'Omega-3', vitamina_d: 'Vitamina D', magnesio: 'Magnesio', multivitaminico: 'Multivitamínico', cafeina: 'Cafeína',
};

export interface SupplementDayDTO {
  supplement: SupplementId;
  label: string;
  /** Tomado el día consultado. */
  taken: boolean;
  doseG: number | null;
  /** Días con toma en los 7 que acaban en el día consultado (la creatina funciona por constancia, no por la hora). */
  daysLast7: number;
}

/** Suplementos y sueño de un día (`GET /api/wellbeing`). */
export interface WellbeingDTO {
  date: string;
  supplements: SupplementDayDTO[];
  sleep: {
    /** Horas de la noche que acaba ese día; null = sin apuntar. */
    hours: number | null;
    /** Media de las noches apuntadas en los 7 días que acaban ese día; null si no hay ninguna. */
    avg7: number | null;
    nights7: number;
  };
}

export const SupplementInputSchema = z.object({
  taken: z.boolean(),
  doseG: z.number().positive().max(100).nullish(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export const SleepInputSchema = z.object({
  /** null borra la noche. */
  hours: z.number().min(0).max(24).nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

// ───────────── Avisos ─────────────

export const REMINDER_KINDS = ['overGoal', 'breakfast', 'lunch', 'dinner'] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora en formato HH:MM');
/** Qué avisos quiere la persona. Una hora a null apaga ese aviso. */
export const ReminderSettingsSchema = z.object({
  /** Avisar al superar el objetivo de kcal del día (el ajustado por el ejercicio). */
  overGoal: z.boolean(),
  /** Si a esa hora no hay desayuno / comida / cena apuntados, avisa. */
  breakfast: hhmm.nullable(),
  lunch: hhmm.nullable(),
  dinner: hhmm.nullable(),
});
export type ReminderSettings = z.infer<typeof ReminderSettingsSchema>;
export const DEFAULT_REMINDERS: ReminderSettings = { overGoal: true, breakfast: '12:00', lunch: '17:00', dinner: '23:00' };

export const PushSubscriptionInputSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(300), auth: z.string().min(10).max(300) }),
});

/** `GET /api/push`: si el servidor puede enviar avisos, su clave pública, la configuración y cuántos dispositivos hay. */
export interface PushStateDTO {
  enabled: boolean;
  publicKey: string | null;
  devices: number;
  reminders: ReminderSettings;
}

// ───────────── Periodo de la carga por músculo ─────────────

/** 7d = últimos 7 días · week = semana natural (lunes a hoy) · 30d = últimos 30 días · month = mes natural (día 1 a hoy). */
export const LOAD_PERIODS = ['7d', 'week', '30d', 'month'] as const;
export type LoadPeriod = (typeof LOAD_PERIODS)[number];
export const LOAD_PERIOD_LABEL: Record<LoadPeriod, string> = { '7d': '7 días', week: 'Esta semana', '30d': '30 días', month: 'Este mes' };

// ───────────── Resumen de entrenamiento (coach) ─────────────

/** Cómo va un ejercicio de fuerza entre su penúltima y su última sesión. */
export interface ExerciseProgressDTO {
  exercise: string;
  /** Sesiones del periodo en que aparece. */
  sessions: number;
  last: { date: string; sets: number; reps: number; weightKg: number | null };
  previous: { date: string; sets: number; reps: number; weightKg: number | null } | null;
  /** up = más carga, o la misma con más repeticiones totales · down = menos · same · new = solo una sesión. */
  trend: 'up' | 'same' | 'down' | 'new';
}

/** Lo que el coach necesita del entrenamiento de un periodo (`get_training_week`). Todo calculado por código. */
export interface TrainingSummaryDTO {
  from: string;
  to: string;
  days: number;
  sessions: number;
  strengthDays: number;
  cardioMinutes: number;
  kcal: number;
  /** Zona orientativa de series por músculo para ESTE periodo (10-20 por semana, escalada a su duración). */
  setsReference: { min: number; max: number };
  muscles: { muscle: MuscleId; label: string; sets: number; cardioMinutes: number; level: MuscleLevel; previousSets: number; zone: 'none' | 'below' | 'in' | 'above' }[];
  leastWorked: MuscleId | null;
  progress: ExerciseProgressDTO[];
  protein: {
    /** g de proteína por kg de peso que corresponden a su meta y a cuánto entrena fuerza. */
    perKgTarget: number;
    /** true = entrena fuerza con regularidad (≥ 2 días por semana de media en 14 días) y por eso el objetivo sube. */
    strengthTraining: boolean;
    targetG: number | null;
    /** Objetivo de proteína vigente (el guardado). */
    goalG: number;
    /** Días de fuerza del periodo con comida registrada: cuántos llegaron al 90 % del objetivo vigente. */
    strengthDaysLogged: number;
    strengthDaysOnTarget: number;
    avgOnStrengthDaysG: number | null;
  };
  sleep: { avgHours: number | null; nights: number };
  creatine: { daysTaken: number; days: number };
  weight: { latestKg: number | null; changeKg: number | null; fromDate: string | null };
}
