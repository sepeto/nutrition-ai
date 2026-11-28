// Usuario, objetivos, preferencias y peso. Quién es el usuario lo decide la sesión (ver `auth.ts` y la API);
// aquí todas las funciones reciben `userId`.
import { prisma } from '@nutrition/database';
import { GoalInputSchema, type Macros, type WeightDTO } from '@nutrition/shared';
import type { z } from 'zod';
import { emitChange } from './events';
import { entryKcal } from './exercise';
import { addDays, today } from './time';

export async function getUser(userId: string) {
  return prisma.user.findUniqueOrThrow({ where: { id: userId } });
}

/** Solo para scripts de consola (smoke, eval): el primer administrador, o el usuario más antiguo. Nunca desde HTTP. */
export async function getDefaultUser() {
  const user = (await prisma.user.findFirst({ where: { isAdmin: true }, orderBy: { createdAt: 'asc' } })) ?? (await prisma.user.findFirst({ orderBy: { createdAt: 'asc' } }));
  if (!user) throw new Error('No hay usuario. Ejecuta `npm run db:seed`.');
  return user;
}

export async function getGoal(userId: string): Promise<Macros> {
  const g = await prisma.userGoal.findFirst({ where: { userId, validTo: null }, orderBy: { validFrom: 'desc' } });
  return g ? { kcal: g.kcal, proteinG: g.proteinG, carbsG: g.carbsG, fatG: g.fatG } : { kcal: 2200, proteinG: 150, carbsG: 230, fatG: 70 };
}

/** Cierra el objetivo vigente y abre uno nuevo: el histórico de objetivos se conserva. */
export async function setGoal(userId: string, raw: z.input<typeof GoalInputSchema>): Promise<Macros> {
  const goal = GoalInputSchema.parse(raw);
  await prisma.$transaction([
    prisma.userGoal.updateMany({ where: { userId, validTo: null }, data: { validTo: new Date() } }),
    prisma.userGoal.create({ data: { userId, ...goal } }),
  ]);
  emitChange('goals');
  return goal;
}

export async function getPreferences(userId: string): Promise<{ key: string; value: string; source: string }[]> {
  const rows = await prisma.userPreference.findMany({ where: { userId }, orderBy: { key: 'asc' } });
  return rows.map((p) => ({ key: p.key, value: p.value, source: p.source }));
}

export async function setPreference(userId: string, key: string, value: string, source: 'USER' | 'LEARNED' = 'USER', learningRecordId?: string) {
  await prisma.userPreference.upsert({
    where: { userId_key: { userId, key } },
    update: { value, source, learningRecordId },
    create: { userId, key, value, source, learningRecordId },
  });
}

export async function logWeight(userId: string, weightKg: number, date?: string): Promise<WeightDTO> {
  if (!(weightKg >= 30 && weightKg <= 300)) throw new RangeError('Peso fuera de rango (30-300 kg)');
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const localDate = date ?? today(user.timezone);
  await prisma.weightLog.upsert({ where: { userId_localDate: { userId, localDate } }, update: { weightKg }, create: { userId, localDate, weightKg } });
  emitChange('weights');
  await recalcAssumedWorkouts(userId, localDate, weightKg);
  return { date: localDate, weightKg };
}

/**
 * Anotar el peso sirve al momento: las sesiones de ejercicio de ESE día nutricional que se guardaron con el peso
 * supuesto (70 kg, `weightAssumed`) se recalculan con el peso real y dejan de estar marcadas. Las de otros días y las
 * ya calculadas con un peso anotado no se tocan. Devuelve cuántas sesiones cambió.
 */
export async function recalcAssumedWorkouts(userId: string, localDate: string, weightKg: number): Promise<number> {
  const count = await prisma.$transaction(async (tx) => {
    const candidates = await tx.workout.findMany({ where: { userId, localDate, weightAssumed: true, deletedAt: null }, select: { id: true }, orderBy: { id: 'asc' } });
    let changed = 0;
    for (const { id } of candidates) {
      // Mismo orden que las escrituras de `workouts.ts`: primero se bloquea la fila de la sesión y después se tocan sus
      // entradas. Así no hay interbloqueo con una corrección simultánea, y se relee lo que haya quedado tras esperar.
      await tx.$queryRaw`SELECT id FROM "Workout" WHERE id = ${id} FOR UPDATE`;
      const w = await tx.workout.findFirst({ where: { id, userId, weightAssumed: true, deletedAt: null }, include: { entries: { include: { exercise: true } } } });
      if (!w) continue;
      for (const e of w.entries) await tx.workoutEntry.update({ where: { id: e.id }, data: { kcal: entryKcal(e.exercise, e, weightKg) } });
      await tx.workout.update({ where: { id: w.id }, data: { bodyWeightKg: weightKg, weightAssumed: false } });
      changed += 1;
    }
    return changed;
  });
  if (count) emitChange('exercise');
  return count;
}

export async function listWeights(userId: string, endDate: string, days: number): Promise<WeightDTO[]> {
  const rows = await prisma.weightLog.findMany({ where: { userId, localDate: { gte: addDays(endDate, -(days - 1)), lte: endDate } }, orderBy: { localDate: 'asc' } });
  return rows.map((w) => ({ date: w.localDate, weightKg: w.weightKg }));
}
