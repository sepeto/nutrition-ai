// Asistente de rutinas (cálculo puro): con el catálogo que se siembra, cada combinación de respuestas da una semana
// coherente (días pedidos, material permitido, sin repetir ejercicio en el día, cantidades por nivel y objetivo), lo
// que la persona ya hace va delante, los músculos a reforzar abren su día y las listas de básicos existen en el catálogo.
import { describe, expect, it } from 'vitest';
import { PLAN_GOALS, PLAN_LEVELS, PLAN_MINUTES, PLAN_PLACES, type ExerciseDTO, type MuscleId, type RoutinePlanInput } from '@nutrition/shared';
import { EXERCISES } from '../../database/prisma/exercises';
import { exercise, routinePlanner, routines } from '../src/index';

const { planRoutine, rankForPlan, STAPLES, HARD } = routinePlanner;

const catalog: ExerciseDTO[] = EXERCISES.map((e) => ({
  id: e.name, name: e.name, kind: e.kind, met: e.met, secondsPerRep: e.secondsPerRep ?? 3, primaryMuscles: exercise.cleanMuscles(e.primary), secondaryMuscles: exercise.cleanMuscles(e.secondary),
  equipment: e.equipment, videoUrl: null, parts: [], stretch: e.stretch, warmup: e.warmup ?? false, howTo: e.howTo ?? [], animation: 'squat', source: 'CATALOG',
  // Como en la base de datos: los músculos llegan reordenados y el que más trabaja lo dice `focus`.
  focus: exercise.exerciseFocus(e.primary, e.secondary, e.parts),
}));
const ctx = { usual: new Set<string>(), bodyKg: 80 };
const base: RoutinePlanInput = { goal: 'muscle', place: 'gym', level: 'mid', minutes: 40, weekdays: [1, 3, 5], focus: [] };
const names = (plan: ReturnType<typeof planRoutine>, weekday: number) => plan.days.find((d) => d.weekday === weekday)!.items.map((i) => i.exercise.name);

describe('listas fijas', () => {
  it('los básicos y los exigentes son ejercicios de fuerza del catálogo', () => {
    const strength = new Set(catalog.filter((e) => e.kind === 'STRENGTH' && !e.stretch).map((e) => e.name));
    expect([...STAPLES, ...HARD].filter((n) => !strength.has(n))).toEqual([]);
  });
});

describe('planRoutine', () => {
  it('toda combinación de respuestas da una semana válida', () => {
    const allowed = { home: ['NONE'], dumbbells: ['NONE', 'DUMBBELLS'], gym: ['NONE', 'DUMBBELLS', 'GYM'] };
    for (const goal of PLAN_GOALS) for (const place of PLAN_PLACES) for (const level of PLAN_LEVELS) for (const minutes of PLAN_MINUTES) {
      for (const weekdays of [[4], [2, 6], [1, 3, 5], [1, 2, 4, 5], [1, 2, 3, 5, 6], [1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6, 7]]) {
        const plan = planRoutine({ goal, place, level, minutes, weekdays, focus: [] }, catalog, ctx);
        const where = `${goal}/${place}/${level}/${minutes}/${weekdays.length}`;
        expect(plan.days.map((d) => d.weekday), where).toEqual(weekdays);
        expect(plan.week.sessions, where).toBe(weekdays.length);
        expect(plan.notes.length, where).toBeGreaterThan(0);
        for (const day of plan.days) {
          const strength = day.items.filter((i) => i.exercise.kind === 'STRENGTH');
          expect(new Set(day.items.map((i) => i.exercise.id)).size, where).toBe(day.items.length); // nada repetido en el día
          expect(strength.length, where).toBeGreaterThanOrEqual(2);
          expect(day.kcal, where).toBeGreaterThan(0);
          for (const item of strength) {
            expect(allowed[place], `${where}: ${item.exercise.name}`).toContain(item.exercise.equipment);
            expect(item.exercise.stretch).toBe(false);
            expect(item.sets, where).toBe(Math.min({ beginner: 2, mid: 3, advanced: 4 }[level], minutes === 20 ? 3 : 4));
            expect(item.minutes).toBeNull();
            // Las alternativas no repiten nada de lo que ya hay ese día.
            expect(item.alternatives.every((a) => !day.items.some((i) => i.exercise.id === a.exercise.id)), where).toBe(true);
            exercise.assertEntryDuration(item.exercise, item); // cantidades que la rutina aceptaría
          }
        }
      }
    }
  });

  it('el reparto depende de los días: cuerpo entero, torso y pierna, o empuje, tirón y pierna', () => {
    expect(planRoutine(base, catalog, ctx).days.map((d) => d.title)).toEqual(['Cuerpo entero', 'Cuerpo entero', 'Cuerpo entero']);
    expect(planRoutine({ ...base, weekdays: [5, 1, 4, 2] }, catalog, ctx).days.map((d) => `${d.weekday} ${d.title}`)).toEqual(['1 Torso', '2 Pierna', '4 Torso', '5 Pierna']);
    expect(planRoutine({ ...base, weekdays: [1, 2, 3, 4, 5, 6] }, catalog, ctx).days.map((d) => d.title)).toEqual(['Empuje', 'Tirón', 'Pierna', 'Empuje', 'Tirón', 'Pierna']);
    // En un día de pierna no hay ejercicios cuyo músculo principal sea del torso.
    const legs = planRoutine({ ...base, weekdays: [1, 2, 4, 5] }, catalog, ctx).days[1]!;
    expect(legs.items.every((i) => !['pecho', 'biceps', 'triceps', 'hombros'].includes(i.exercise.focus[0]!.muscle))).toBe(true);
  });

  it('el tiempo decide cuántos ejercicios y el objetivo, las repeticiones y el cardio', () => {
    const count = (minutes: 20 | 40 | 60, goal: 'muscle' | 'fat' | 'health') => planRoutine({ ...base, minutes, goal }, catalog, ctx).days[0]!.items;
    expect(count(20, 'muscle')).toHaveLength(3);
    expect(count(40, 'muscle')).toHaveLength(5);
    expect(count(60, 'muscle')).toHaveLength(7);
    expect(count(40, 'muscle').every((i) => i.exercise.kind === 'STRENGTH' && (i.reps === 10 || i.exercise.secondsPerRep === 1))).toBe(true);
    const fat = count(40, 'fat');
    expect(fat).toHaveLength(5); // 4 de fuerza + el cardio
    expect(fat.at(-1)).toMatchObject({ minutes: 12, sets: null, exercise: { kind: 'CARDIO', name: 'Elíptica' } });
    expect(fat[0]!.reps).toBe(15);
    expect(planRoutine({ ...base, goal: 'fat', minutes: 40 }, catalog, ctx).week.cardioMinutes).toBe(36);
    expect(planRoutine({ ...base, goal: 'fat', place: 'home' }, catalog, ctx).days[0]!.items.at(-1)!.exercise.name).toBe('Caminar rápido');
  });

  it('elige básicos del sitio: máquinas en el gimnasio, peso corporal en casa', () => {
    expect(names(planRoutine({ ...base, minutes: 20 }, catalog, ctx), 1)).toEqual(['Sentadilla con barra', 'Press de banca', 'Jalón al pecho']);
    expect(names(planRoutine({ ...base, minutes: 20, place: 'home' }, catalog, ctx), 1)).toEqual(['Sentadillas', 'Flexiones', 'Remo invertido bajo una mesa']);
    expect(names(planRoutine({ ...base, minutes: 20, place: 'dumbbells' }, catalog, ctx), 1)).toEqual(['Sentadilla goblet', 'Press de pecho con mancuernas', 'Remo con mancuerna']);
  });

  it('a quien empieza no le tocan los exigentes; un isométrico va en segundos', () => {
    const picked = planRoutine({ ...base, place: 'home', level: 'beginner', minutes: 60, weekdays: [1, 2, 3, 4, 5, 6] }, catalog, ctx).days.flatMap((d) => d.items.map((i) => i.exercise.name));
    expect(picked.filter((n) => HARD.includes(n))).toEqual([]);
    const plank = planRoutine({ ...base, place: 'home', level: 'advanced', minutes: 60 }, catalog, ctx).days.flatMap((d) => d.items).find((i) => i.exercise.secondsPerRep === 1 && i.exercise.kind === 'STRENGTH');
    if (plank) expect(plank.reps).toBe(45);
  });

  it('lo que la persona ya hace va delante, y los músculos a reforzar abren su día', () => {
    expect(rankForPlan(catalog, 'pecho', base, new Set(['Cruce de poleas']))[0]!.name).toBe('Cruce de poleas');
    const plan = planRoutine({ ...base, minutes: 20, focus: ['gemelos'] }, catalog, { ...ctx, usual: new Set(['Cruce de poleas']) });
    expect(plan.days[0]!.items[0]!.exercise.primaryMuscles).toContain('gemelos');
    expect(plan.days.flatMap((d) => d.items.map((i) => i.exercise.name))).toContain('Cruce de poleas');
    expect(plan.notes.some((n) => n.includes('gemelos'))).toBe(true);
    // En torso y pierna, la prioridad solo entra en los días de su zona.
    const split = planRoutine({ ...base, weekdays: [1, 2, 4, 5], focus: ['gluteos'] }, catalog, ctx);
    expect(split.days.map((d) => d.items[0]!.exercise.primaryMuscles.includes('gluteos'))).toEqual([false, true, false, true]);
  });

  it('las kcal salen de la fórmula con el peso de la persona y la semana suma sus días', () => {
    const plan = planRoutine(base, catalog, ctx);
    const first = plan.days[0]!.items[0]!;
    expect(first.kcal).toBe(exercise.entryKcal(first.exercise, first, 80));
    expect(plan.week.kcal).toBeCloseTo(plan.days.reduce((s, d) => s + d.kcal, 0), 0);
    expect(planRoutine(base, catalog, { ...ctx, bodyKg: 60 }).week.kcal).toBeLessThan(plan.week.kcal);
    expect(plan.week.muscles.find((m) => m.muscle === 'pecho')!.sets).toBeGreaterThan(0);
    expect(plan.name).toBe('Fuerza · 3 días');
  });

  it('avisa de dos días de cuerpo entero seguidos y rechaza respuestas imposibles', () => {
    expect(planRoutine({ ...base, weekdays: [2, 3, 6] }, catalog, ctx).notes.some((n) => n.includes('martes') && n.includes('miércoles'))).toBe(true);
    expect(planRoutine(base, catalog, ctx).notes.some((n) => n.includes('van seguidos'))).toBe(false);
    expect(() => planRoutine({ ...base, weekdays: [] }, catalog, ctx)).toThrow();
    expect(() => planRoutine({ ...base, weekdays: [1, 1] }, catalog, ctx)).toThrow();
    expect(() => planRoutine({ ...base, minutes: 30 as never }, catalog, ctx)).toThrow();
  });
});

describe('vigencia', () => {
  it('termina el domingo de la última semana, contando la de hoy (salvo en domingo)', () => {
    expect(routines.routineEndDate('2026-11-30', 1)).toBe('2026-12-06'); // lunes → su domingo
    expect(routines.routineEndDate('2026-12-03', 1)).toBe('2026-12-06'); // jueves → el mismo domingo
    expect(routines.routineEndDate('2026-12-06', 1)).toBe('2026-12-13'); // en domingo la semana ya está acabada: cuenta la siguiente
    expect(routines.routineEndDate('2026-12-03', 4)).toBe('2026-12-27');
  });
});
