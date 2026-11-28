// Ficha del usuario (altura, edad, sexo, actividad, meta, restricciones, notas), objetivo sugerido y balance de energía del día.
// El objetivo lo calcula el código (Mifflin-St Jeor + factor de actividad), nunca el modelo: regla 2 del proyecto.
import { prisma } from '@nutrition/database';
import { ProfileInputSchema, type ActivityLevel, type EnergyDTO, type GoalType, type Macros, type ProfileDTO, type ProfileInput, type Sex, type SuggestedGoalDTO } from '@nutrition/shared';
import { emitChange } from './events';
import { addDays, today } from './time';

/**
 * Factor sobre el metabolismo basal por el movimiento del DÍA A DÍA (trabajo, caminar), sin deporte: el deporte se
 * suma aparte con el ejercicio registrado (`workouts.ts`), para no contarlo dos veces. Los valores no han cambiado.
 */
export const ACTIVITY_FACTOR: Record<ActivityLevel, number> = { SEDENTARY: 1.2, LIGHT: 1.375, MODERATE: 1.55, HIGH: 1.725, VERY_HIGH: 1.9 };
/** Ajuste sobre el gasto: −20 % para perder (déficit moderado), +10 % para ganar. */
const GOAL_ADJUST: Record<GoalType, number> = { LOSE: 0.8, MAINTAIN: 1, GAIN: 1.1 };
/** Proteína por kg de peso según la meta (rango habitual 1,6-2,2 g/kg en déficit o con entrenamiento). */
export const PROTEIN_PER_KG: Record<GoalType, number> = { LOSE: 2.0, MAINTAIN: 1.6, GAIN: 1.8 };
/**
 * Con entrenamiento de fuerza regular la proteína sube 0,2 g/kg (tope del rango habitual, 2,2): es cuando más se
 * aprovecha. «Regular» = al menos `STRENGTH_DAYS_PER_WEEK` días de fuerza por semana, de media en los últimos 14 días.
 */
export const PROTEIN_STRENGTH_BONUS = 0.2;
export const STRENGTH_DAYS_PER_WEEK = 2;
export const STRENGTH_WINDOW_DAYS = 14;
export const trainsStrength = (strengthDaysPerWeek: number) => strengthDaysPerWeek >= STRENGTH_DAYS_PER_WEEK;
/** g de proteína por kg de peso según la meta y si entrena fuerza con regularidad. */
export const proteinPerKg = (goalType: GoalType, strengthDaysPerWeek = 0) =>
  Math.round((PROTEIN_PER_KG[goalType] + (trainsStrength(strengthDaysPerWeek) ? PROTEIN_STRENGTH_BONUS : 0)) * 10) / 10;
const FAT_SHARE = 0.27; // 27 % de las kcal en grasa
const MIN_KCAL: Record<Sex, number> = { MALE: 1500, FEMALE: 1200 };

export function ageOn(birthDate: string, onDate: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number];
  const [y, m, d] = onDate.split('-').map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

const round10 = (n: number) => Math.round(n / 10) * 10;

type BodyData = { weightKg: number | null; heightCm: number | null; age: number | null; sex: Sex | null };

/** Qué falta en la ficha para calcular el metabolismo basal. */
function missingForBmr(p: BodyData): string[] {
  const missing: string[] = [];
  if (!p.weightKg) missing.push('peso');
  if (!p.heightCm) missing.push('altura');
  if (p.age == null) missing.push('fecha de nacimiento');
  if (!p.sex) missing.push('sexo');
  return missing;
}

/** Metabolismo basal (Mifflin-St Jeor), en kcal al día. */
export const basalMetabolicRate = (p: { weightKg: number; heightCm: number; age: number; sex: Sex }) =>
  Math.round(10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'MALE' ? 5 : -161));

/**
 * Balance de energía de un día (cálculo puro): gasto = basal + movimiento diario (basal × (factor de actividad − 1)) +
 * ejercicio registrado (kcal netas); balance = comido − gasto. Si falta algo en la ficha no se inventa: lo que no se
 * puede calcular va a `null` y `missing` dice qué falta.
 */
export function computeEnergy(p: BodyData & { activityLevel: ActivityLevel | null }, eatenKcal: number, exerciseKcal: number): EnergyDTO {
  const missing = missingForBmr(p);
  const bmrKcal = missing.length ? null : basalMetabolicRate({ weightKg: p.weightKg!, heightCm: p.heightCm!, age: p.age!, sex: p.sex! });
  if (!p.activityLevel) missing.push('nivel de actividad');
  const dailyMovementKcal = bmrKcal !== null && p.activityLevel ? Math.round(bmrKcal * (ACTIVITY_FACTOR[p.activityLevel] - 1)) : null;
  const eaten = Math.round(eatenKcal);
  const exercise = Math.round(exerciseKcal);
  const totalExpenditureKcal = bmrKcal !== null && dailyMovementKcal !== null ? bmrKcal + dailyMovementKcal + exercise : null;
  return {
    eatenKcal: eaten, bmrKcal, dailyMovementKcal, exerciseKcal: exercise, totalExpenditureKcal,
    balanceKcal: totalExpenditureKcal === null ? null : eaten - totalExpenditureKcal, missing,
  };
}

/** Cálculo puro. Devuelve qué falta si no hay datos suficientes. */
export function computeSuggestedGoal(p: { weightKg: number | null; heightCm: number | null; age: number | null; sex: Sex | null; activityLevel: ActivityLevel | null; goalType: GoalType | null; strengthDaysPerWeek?: number }): SuggestedGoalDTO {
  const missing = missingForBmr(p);
  if (!p.activityLevel) missing.push('nivel de actividad');
  const strength = trainsStrength(p.strengthDaysPerWeek ?? 0);
  if (missing.length) return { goal: null, bmr: null, tdee: null, missing, explanation: `Faltan datos para calcularlo: ${missing.join(', ')}.`, proteinPerKg: null, strengthTraining: strength };

  const goalType = p.goalType ?? 'MAINTAIN';
  const w = p.weightKg!;
  const bmr = basalMetabolicRate({ weightKg: w, heightCm: p.heightCm!, age: p.age!, sex: p.sex! });
  const tdee = Math.round(bmr * ACTIVITY_FACTOR[p.activityLevel!]);
  const kcal = Math.min(6000, Math.max(MIN_KCAL[p.sex!], round10(tdee * GOAL_ADJUST[goalType])));
  const perKg = proteinPerKg(goalType, p.strengthDaysPerWeek);
  const proteinG = Math.round(w * perKg);
  const fatG = Math.round((kcal * FAT_SHARE) / 9);
  const carbsG = Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
  const goal: Macros = { kcal, proteinG, carbsG, fatG };
  const meta = { LOSE: 'perder grasa (−20 %)', MAINTAIN: 'mantener', GAIN: 'ganar masa (+10 %)' }[goalType];
  return {
    goal, bmr, tdee, missing: [], proteinPerKg: perKg, strengthTraining: strength,
    explanation: `Metabolismo basal ${bmr} kcal × actividad del día a día ${ACTIVITY_FACTOR[p.activityLevel!]} = gasto ${tdee} kcal sin contar el deporte; meta ${meta} → ${kcal} kcal. ` +
      `Proteína ${String(perKg).replace('.', ',')} g por kilo de peso (${proteinG} g${strength ? '; sube 0,2 g/kg porque entrenas fuerza 2 o más días por semana' : ''}), grasa 27 % de las kcal, el resto hidratos. ` +
      `El ejercicio que registres sube el objetivo de ese día en la mitad de lo gastado.${p.goalType ? '' : ' (Sin meta indicada: se asume mantener.)'}`,
  };
}

async function latestWeight(userId: string): Promise<number | null> {
  const w = await prisma.weightLog.findFirst({ where: { userId }, orderBy: { localDate: 'desc' } });
  return w?.weightKg ?? null;
}

export async function getProfile(userId: string): Promise<ProfileDTO> {
  const [user, p, weightKg] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId } }),
    prisma.userProfile.findUnique({ where: { userId } }),
    latestWeight(userId),
  ]);
  return {
    heightCm: p?.heightCm ?? null, birthDate: p?.birthDate ?? null, age: p?.birthDate ? ageOn(p.birthDate, today(user.timezone)) : null,
    sex: p?.sex ?? null, activityLevel: p?.activityLevel ?? null, goalType: p?.goalType ?? null,
    restrictions: p?.restrictions ?? null, diet: p?.diet ?? null, notes: p?.notes ?? null, weightKg,
  };
}

/** Actualiza solo los campos que vienen; `null` o texto vacío borran. */
export async function updateProfile(userId: string, raw: ProfileInput): Promise<ProfileDTO> {
  const input = ProfileInputSchema.parse(raw);
  const data = Object.fromEntries(
    Object.entries(input).filter(([, v]) => v !== undefined).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v]),
  );
  if (data.birthDate) {
    const age = ageOn(data.birthDate as string, new Date().toISOString().slice(0, 10));
    if (age < 12 || age > 110) throw new RangeError('Fecha de nacimiento fuera de rango');
  }
  await prisma.userProfile.upsert({ where: { userId }, update: data, create: { userId, ...data } });
  emitChange('profile');
  return getProfile(userId);
}

/** Días de fuerza por semana, de media, en los 14 días que acaban hoy (días distintos con alguna serie registrada). */
export async function strengthDaysPerWeek(userId: string): Promise<number> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const end = today(user.timezone);
  const rows = await prisma.workout.findMany({
    where: { userId, deletedAt: null, localDate: { gte: addDays(end, 1 - STRENGTH_WINDOW_DAYS), lte: end }, entries: { some: { sets: { not: null }, exercise: { stretch: false } } } },
    select: { localDate: true }, distinct: ['localDate'],
  });
  return (rows.length * 7) / STRENGTH_WINDOW_DAYS;
}

export async function suggestGoal(userId: string): Promise<SuggestedGoalDTO> {
  const [card, strength] = await Promise.all([getProfile(userId), strengthDaysPerWeek(userId)]);
  return computeSuggestedGoal({ ...card, strengthDaysPerWeek: strength });
}
