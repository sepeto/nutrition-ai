// Herramientas de ejercicio del servidor MCP, llamadas directamente (sin modelo) contra el PostgreSQL real: buscar,
// registrar (artefacto `workout`, idempotente en el turno), ver el día con su balance, corregir, rutina y borrar.
// También que toda herramienta que nombra el frontmatter de un agente existe en el servidor.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nutrition/database';
import type { Artifact } from '@nutrition/shared';
import { readAgentFiles } from '../src/runtime/agentDefs';
import { createNutritionServer, type ToolContext } from '../src/tools/nutritionServer';

let userId: string;
let ctx: ToolContext;
let run: (name: string, args?: Record<string, unknown>) => Promise<any>;

beforeAll(async () => {
  userId = (await prisma.user.create({ data: { name: 'test-herramientas-ejercicio' } })).id;
  ctx = { userId, isAdmin: false, turnId: `turno-test-${userId}`, timezone: 'Europe/Madrid', photos: new Map(), artifacts: [], studiedCorrections: [] };
  const { tools } = createNutritionServer(ctx);
  run = async (name, args = {}) => {
    const t = tools.find((x) => x.name === name)!;
    const res = await (t.handler as (a: unknown, extra: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }>)(args, {});
    const text = res.content[0]!.text;
    return res.isError ? { error: text } : JSON.parse(text);
  };
});
afterAll(async () => {
  await prisma.user.delete({ where: { id: userId } });
  await prisma.exerciseCatalog.deleteMany({ where: { normalizedName: { startsWith: 'herramienta de prueba' } } });
  await prisma.$disconnect();
});

describe('herramientas de ejercicio', () => {
  it('las herramientas que nombran los agentes existen en el servidor', async () => {
    const { toolNames } = createNutritionServer(ctx);
    const named = (await readAgentFiles()).flatMap((a) => a.tools.filter((t) => t.startsWith('mcp__nutrition__')));
    expect(named.filter((t) => !toolNames.includes(t))).toEqual([]);
    const orchestrator = (await readAgentFiles()).find((a) => a.name === 'orchestrator')!;
    for (const t of ['search_exercise', 'log_workout', 'update_workout_entry', 'delete_workout', 'get_routine', 'set_routine']) {
      expect(orchestrator.tools, t).toContain(`mcp__nutrition__${t}`);
    }
  });

  it('buscar, registrar, ver el día, corregir, rutina y borrar', async () => {
    const found = await run('search_exercise', { query: 'flexiones' });
    expect(found[0]).toMatchObject({ name: 'Flexiones', kind: 'STRENGTH', primary_muscles: ['pecho', 'triceps'] });

    const args = { entries: [
      { exercise_id: found[0].id, sets: 3, reps: 15 },
      { name: 'Herramienta de prueba remo raro', estimate: { kind: 'CARDIO', met: 40, primary_muscles: ['dorsales'] }, minutes: 30 },
    ] };
    const logged = await run('log_workout', args);
    expect(logged.workout).toMatchObject({ kcal: 545.7, weight_assumed_kg: 70 }); // flexiones 20,7 + (16 − 1) × 70 × 0,5 = 525 (MET acotado a 16)
    expect(logged.workout.entries.map((e: { exercise: string }) => e.exercise)).toEqual(['Flexiones', 'Herramienta de prueba remo raro']);
    expect(logged.day).toMatchObject({ exercise_kcal: 545.7, goal_kcal_today: 2200 + 273, muscles: { primary: ['pecho', 'triceps', 'dorsales'] } });
    expect(logged.note).toContain('70 kg');
    expect(ctx.artifacts).toEqual<Artifact[]>([{ type: 'workout', workoutId: logged.workout.workout_id }]);
    // La misma llamada en el mismo turno no duplica la sesión.
    expect((await run('log_workout', args)).workout.workout_id).toBe(logged.workout.workout_id);

    const day = await run('get_day');
    expect(day).toMatchObject({ goal: { kcal: 2473, proteinG: 150 }, base_goal_kcal: 2200, remaining: { kcal: 2473 }, exercise: { kcal: 545.7 } });
    expect(day.exercise.workouts).toHaveLength(1);
    expect(day.energy).toMatchObject({ exerciseKcal: 546, balanceKcal: null });
    expect(day.energy.missing).toContain('peso');

    const entryId: string = logged.workout.entries[1].entry_id;
    const fixed = await run('update_workout_entry', { entry_id: entryId.slice(0, -1), minutes: 20 }); // id con una letra de menos: se repara
    expect(fixed.workout.entries[1]).toMatchObject({ minutes: 20, kcal: 350 });
    expect((await run('update_workout_entry', { entry_id: entryId, minutes: 20, sets: 2 })).error).toMatch(/^ERROR/);
    expect((await run('log_workout', { entries: [{ name: 'sin estimación', minutes: 10 }] })).error).toMatch(/^ERROR/);

    // La hora que da el modelo se acota como la sesión manual: nunca futuro, como mucho 6 días atrás. Y nada se guarda.
    const entries = [{ exercise_id: found[0].id, sets: 2, reps: 10 }];
    const iso = (days: number) => new Date(Date.now() + days * 86400_000).toISOString();
    expect((await run('log_workout', { performed_at: iso(2), entries })).error).toMatch(/^ERROR: performed_at .* está en el futuro/);
    expect((await run('log_workout', { performed_at: iso(-30), entries })).error).toMatch(/^ERROR: performed_at .* demasiado antiguo: solo se puede registrar ejercicio de los últimos 6 días/);
    expect((await run('log_workout', { performed_at: 'ayer por la tarde', entries })).error).toMatch(/^ERROR: performed_at .* no es una fecha ISO 8601 válida/);
    expect((await run('get_day')).exercise.workouts).toHaveLength(1);
    const yesterday = await run('log_workout', { performed_at: iso(-1), entries });
    expect(yesterday.workout.entries).toHaveLength(1);
    expect(await run('delete_workout', { workout_id: yesterday.workout.workout_id })).toEqual({ deleted: yesterday.workout.workout_id });
    // Y los topes de cantidad vuelven como error legible.
    expect((await run('log_workout', { entries: [{ exercise_id: found[0].id, sets: 100, reps: 1000 }] })).error).toMatch(/Como mucho 30 series/);

    expect((await run('get_routine')).routine).toBeNull();
    const routine = await run('set_routine', { name: 'Semana', items: [{ weekday: 1, exercise_id: found[0].id, sets: 3, reps: 15 }, { weekday: 3, exercise_id: found[0].id, minutes: 10 }] });
    expect(routine.items.map((i: { day: string }) => i.day)).toEqual(['lunes', 'miércoles']);
    expect((await run('get_routine')).routine.name).toBe('Semana');

    expect(await run('delete_workout', { workout_id: logged.workout.workout_id })).toEqual({ deleted: logged.workout.workout_id });
    expect((await run('get_day')).exercise.kcal).toBe(0);
  }, 90_000); // muchas llamadas seguidas contra la base de datos real: con la máquina cargada pasa de los 20 s por defecto
});
