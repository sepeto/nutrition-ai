// Herramientas de entrenamiento, suplementos y sueño del servidor MCP, llamadas directamente (sin modelo) contra el
// PostgreSQL real: lo que ve el coach con `get_training_week` y lo que registra el orquestador con `log_supplement` y
// `log_sleep`. También que cada agente nombra las herramientas y skills que le tocan.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nutrition/database';
import { readAgentFiles } from '../src/runtime/agentDefs';
import { createNutritionServer, type ToolContext } from '../src/tools/nutritionServer';

const NAME = 'Herramienta de entreno de prueba';
let userId: string;
let run: (name: string, args?: Record<string, unknown>) => Promise<any>;

beforeAll(async () => {
  userId = (await prisma.user.create({ data: { name: 'test-herramientas-entreno' } })).id;
  const ctx: ToolContext = { userId, isAdmin: false, turnId: `turno-entreno-${userId}`, timezone: 'Europe/Madrid', photos: new Map(), artifacts: [], studiedCorrections: [] };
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
  await prisma.exerciseCatalog.deleteMany({ where: { normalizedName: { startsWith: 'herramienta de entreno de prueba' } } });
  await prisma.$disconnect();
});

describe('herramientas de entrenamiento, suplementos y sueño', () => {
  it('el coach tiene la herramienta y la skill; el orquestador registra suplementos y sueño', async () => {
    const agents = await readAgentFiles();
    const coach = agents.find((a) => a.name === 'nutrition-coach')!;
    expect(coach.tools).toContain('mcp__nutrition__get_training_week');
    expect(coach.skills).toEqual(['coaching-diario', 'coaching-entrenamiento']);
    for (const skill of agents.flatMap((a) => a.skills)) {
      expect(existsSync(path.join(__dirname, '..', 'workspace', '.claude', 'skills', skill, 'SKILL.md')), skill).toBe(true);
    }
    const orchestrator = agents.find((a) => a.name === 'orchestrator')!;
    expect(orchestrator.tools).toEqual(expect.arrayContaining(['mcp__nutrition__log_supplement', 'mcp__nutrition__log_sleep']));
    expect(orchestrator.tools).not.toContain('mcp__nutrition__get_training_week'); // el análisis es del coach
  });

  it('log_supplement marca la toma una vez al día y rechaza lo que no está en la lista', async () => {
    expect(await run('log_supplement', { supplement: 'creatina', dose_g: 5 })).toMatchObject({ supplement: 'Creatina', taken: true, dose_g: 5, days_last_7: 1 });
    expect(await run('log_supplement', { supplement: 'creatina' })).toMatchObject({ days_last_7: 1 });
    expect(await prisma.supplementLog.count({ where: { userId } })).toBe(1);
    expect((await run('log_supplement', { supplement: 'creatina', date: '2999-01-01' })).error).toMatch(/futuro/);
  });

  it('log_sleep apunta la noche y devuelve la media', async () => {
    expect(await run('log_sleep', { hours: 6.5 })).toMatchObject({ hours: 6.5, avg_last_7: 6.5, nights_last_7: 1 });
    expect((await run('log_sleep', { hours: 40 })).error).toMatch(/fuera de rango/);
  });

  it('get_training_week da series, zona, progreso, proteína, sueño y creatina ya calculados', async () => {
    const estimate = { kind: 'STRENGTH', met: 5, primary_muscles: ['pecho'], secondary_muscles: ['triceps'] };
    await run('log_workout', { entries: [{ name: NAME, estimate, sets: 4, reps: 10, weight_kg: 40 }] });
    const t = await run('get_training_week');
    expect(t).toMatchObject({ days: 7, sessions: 1, strength_days: 1, sets_reference: { min: 10, max: 20 }, least_worked: 'Hombros', creatine: { days_taken: 1, of_days: 7 }, sleep: { avg_hours: 6.5, nights: 1 } });
    expect(t.muscles.find((m: { muscle: string }) => m.muscle === 'Pecho')).toEqual({ muscle: 'Pecho', sets: 4, previous_sets: 0, zone: 'below' });
    expect(t.muscles.find((m: { muscle: string }) => m.muscle === 'Gemelos')).toMatchObject({ zone: 'none' });
    expect(t.progress).toEqual([expect.objectContaining({ exercise: NAME, trend: 'new', sessions: 1 })]);
    expect(t.protein).toMatchObject({ per_kg_target: 1.6, strength_training: false, strength_days_logged: 0 });
    expect(t.protein.target_g).toBeUndefined(); // sin peso anotado no se inventa
    expect(await run('get_training_week', { period: 'month' })).toMatchObject({ sessions: 1 });
  });
});
