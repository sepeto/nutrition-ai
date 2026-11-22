// Ficha del usuario (altura, edad, sexo, actividad, meta, restricciones, notas) y objetivo sugerido.
// El objetivo lo calcula el código (Mifflin-St Jeor + factor de actividad), nunca el modelo: regla 2 del proyecto.
import { prisma } from '@nutrition/database';
import { ProfileInputSchema, type ActivityLevel, type GoalType, type Macros, type ProfileDTO, type ProfileInput, type Sex, type SuggestedGoalDTO } from '@nutrition/shared';
import { emitChange } from './events';
import { today } from './time';

export const ACTIVITY_FACTOR: Record<ActivityLevel, number> = { SEDENTARY: 1.2, LIGHT: 1.375, MODERATE: 1.55, HIGH: 1.725, VERY_HIGH: 1.9 };
/** Ajuste sobre el gasto: −20 % para perder (déficit moderado), +10 % para ganar. */
const GOAL_ADJUST: Record<GoalType, number> = { LOSE: 0.8, MAINTAIN: 1, GAIN: 1.1 };
/** Proteína por kg de peso según la meta (rango habitual 1,6-2,2 g/kg en déficit o con entrenamiento). */
const PROTEIN_PER_KG: Record<GoalType, number> = { LOSE: 2.0, MAINTAIN: 1.6, GAIN: 1.8 };
const FAT_SHARE = 0.27; // 27 % de las kcal en grasa
const MIN_KCAL: Record<Sex, number> = { MALE: 1500, FEMALE: 1200 };

export function ageOn(birthDate: string, onDate: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number];
  const [y, m, d] = onDate.split('-').map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

const round10 = (n: number) => Math.round(n / 10) * 10;

/** Cálculo puro. Devuelve qué falta si no hay datos suficientes. */
export function computeSuggestedGoal(p: { weightKg: number | null; heightCm: number | null; age: number | null; sex: Sex | null; activityLevel: ActivityLevel | null; goalType: GoalType | null }): SuggestedGoalDTO {
  const missing: string[] = [];
  if (!p.weightKg) missing.push('peso');
  if (!p.heightCm) missing.push('altura');
  if (p.age == null) missing.push('fecha de nacimiento');
  if (!p.sex) missing.push('sexo');
  if (!p.activityLevel) missing.push('nivel de actividad');
  if (missing.length) return { goal: null, bmr: null, tdee: null, missing, explanation: `Faltan datos para calcularlo: ${missing.join(', ')}.` };

  const goalType = p.goalType ?? 'MAINTAIN';
  const w = p.weightKg!;
  const bmr = Math.round(10 * w + 6.25 * p.heightCm! - 5 * p.age! + (p.sex === 'MALE' ? 5 : -161));
  const tdee = Math.round(bmr * ACTIVITY_FACTOR[p.activityLevel!]);
  const kcal = Math.min(6000, Math.max(MIN_KCAL[p.sex!], round10(tdee * GOAL_ADJUST[goalType])));
  const proteinG = Math.round(w * PROTEIN_PER_KG[goalType]);
  const fatG = Math.round((kcal * FAT_SHARE) / 9);
  const carbsG = Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
  const goal: Macros = { kcal, proteinG, carbsG, fatG };
  const meta = { LOSE: 'perder grasa (−20 %)', MAINTAIN: 'mantener', GAIN: 'ganar masa (+10 %)' }[goalType];
  return {
    goal, bmr, tdee, missing: [],
    explanation: `Metabolismo basal ${bmr} kcal × actividad ${ACTIVITY_FACTOR[p.activityLevel!]} = gasto ${tdee} kcal; meta ${meta} → ${kcal} kcal. ` +
      `Proteína ${PROTEIN_PER_KG[goalType]} g/kg, grasa 27 % de las kcal, el resto hidratos.${p.goalType ? '' : ' (Sin meta indicada: se asume mantener.)'}`,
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

export async function suggestGoal(userId: string): Promise<SuggestedGoalDTO> {
  return computeSuggestedGoal(await getProfile(userId));
}
