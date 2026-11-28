// Ficha del usuario, objetivo sugerido (cálculo puro) y reglas aprendidas por alcance (FOOD compartida, PERSONAL propia).
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nutrition/database';
import { learning, profile, users } from '../src/index';

describe('objetivo sugerido (Mifflin-St Jeor)', () => {
  const base = { weightKg: 80, heightCm: 180, age: 30, sex: 'MALE' as const, activityLevel: 'MODERATE' as const, goalType: 'MAINTAIN' as const };

  it('hombre de 80 kg, 180 cm, 30 años, actividad moderada, mantener', () => {
    const s = profile.computeSuggestedGoal(base);
    expect(s.bmr).toBe(1780); // 800 + 1125 − 150 + 5
    expect(s.tdee).toBe(2759); // ×1,55
    expect(s.goal).toMatchObject({ kcal: 2760, proteinG: 128 }); // 1,6 g/kg
    const g = s.goal!;
    expect(Math.abs(g.proteinG * 4 + g.carbsG * 4 + g.fatG * 9 - g.kcal)).toBeLessThan(10); // los macros cuadran con las kcal
  });

  it('perder grasa: −20 % y más proteína; nunca por debajo del mínimo', () => {
    const s = profile.computeSuggestedGoal({ ...base, goalType: 'LOSE' });
    expect(s.goal!.kcal).toBe(2210);
    expect(s.goal!.proteinG).toBe(160);
    const tiny = profile.computeSuggestedGoal({ weightKg: 45, heightCm: 150, age: 70, sex: 'FEMALE', activityLevel: 'SEDENTARY', goalType: 'LOSE' });
    expect(tiny.goal!.kcal).toBe(1200);
  });

  it('proteína por kilo de peso según la meta (2,0 perder · 1,6 mantener · 1,8 ganar) y las kcal siguen cuadrando', () => {
    for (const [goalType, perKg] of [['LOSE', 2.0], ['MAINTAIN', 1.6], ['GAIN', 1.8]] as const) {
      for (const weightKg of [60, 95]) {
        const s = profile.computeSuggestedGoal({ ...base, weightKg, goalType });
        const g = s.goal!;
        expect(g.proteinG).toBe(Math.round(weightKg * perKg));
        expect(Math.abs(g.proteinG * 4 + g.carbsG * 4 + g.fatG * 9 - g.kcal)).toBeLessThan(10);
        expect(s.explanation).toContain(`${String(perKg).replace('.', ',')} g por kilo de peso (${g.proteinG} g)`);
        expect(s.explanation).toContain('sin contar el deporte');
      }
    }
    expect(profile.computeSuggestedGoal({ ...base, goalType: 'GAIN' }).goal).toMatchObject({ kcal: 3030, proteinG: 144 }); // 2759 × 1,1 · 80 × 1,8
  });

  it('dice qué falta si no hay datos', () => {
    const s = profile.computeSuggestedGoal({ weightKg: null, heightCm: 170, age: null, sex: null, activityLevel: 'LIGHT', goalType: null });
    expect(s.goal).toBeNull();
    expect(s.missing).toEqual(['peso', 'fecha de nacimiento', 'sexo']);
  });

  it('edad exacta según el cumpleaños', () => {
    expect(profile.ageOn('1990-06-15', '2026-06-14')).toBe(35);
    expect(profile.ageOn('1990-06-15', '2026-06-15')).toBe(36);
  });
});

describe('ficha y reglas por usuario', () => {
  let userId = '';
  let rulesDir = '';
  beforeAll(async () => {
    userId = (await prisma.user.create({ data: { name: 'test-profile' } })).id;
    rulesDir = await mkdtemp(path.join(tmpdir(), 'rules-'));
  });
  afterAll(async () => {
    await prisma.user.delete({ where: { id: userId } });
    await rm(rulesDir, { recursive: true, force: true });
    await prisma.$disconnect();
  });

  it('guarda solo lo que llega, borra con null y calcula con el último peso', async () => {
    await profile.updateProfile(userId, { heightCm: 165, sex: 'FEMALE', restrictions: '  lactosa  ' });
    let p = await profile.getProfile(userId);
    expect(p).toMatchObject({ heightCm: 165, sex: 'FEMALE', restrictions: 'lactosa', birthDate: null });
    expect((await profile.suggestGoal(userId)).missing).toEqual(['peso', 'fecha de nacimiento', 'nivel de actividad']);

    await profile.updateProfile(userId, { birthDate: '1995-03-01', activityLevel: 'LIGHT', goalType: 'LOSE', restrictions: null });
    await users.logWeight(userId, 62);
    p = await profile.getProfile(userId);
    expect(p).toMatchObject({ heightCm: 165, restrictions: null, weightKg: 62 });
    expect((await profile.suggestGoal(userId)).goal).not.toBeNull();
    await expect(profile.updateProfile(userId, { heightCm: 20 })).rejects.toThrow();
  });

  it('una regla PERSONAL aceptada no se escribe en el fichero común; una FOOD sí', async () => {
    const personal = await learning.proposeLearning(userId, { scope: 'PERSONAL', title: 'Café con avena', rule: 'Cuando diga café, asumir bebida de avena.', evidence: '3 de 3 correcciones', confidence: 0.8 });
    const food = await learning.proposeLearning(userId, { scope: 'FOOD', title: 'Rebanada de pan de molde', rule: 'Una rebanada de pan de molde pesa 30 g.', evidence: '4 correcciones a 30 g', confidence: 0.9 });
    await learning.decideLearning(userId, personal.id, true, rulesDir);
    await learning.decideLearning(userId, food.id, true, rulesDir);
    const files = await readdir(rulesDir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/rebanada/);
    const accepted = await learning.listLearnings(userId, 'ACCEPTED');
    expect(accepted.find((l) => l.id === personal.id)?.scope).toBe('PERSONAL');
  });
});
