// Contrato de los agentes, sin modelo: lo que cada `.md` de agente nombra existe de verdad (herramientas, skills,
// rúbrica del juez), nadie tiene más permisos de la cuenta y los frenos de coste y de vueltas siguen puestos.
// Si alguien añade una herramienta y olvida su etiqueta, o un agente nombra una skill que no existe, falla aquí.
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { planTurn, TURN_BUDGET_USD } from '../src/chatTurn';
import { RUBRICS_DIR, SKILLS_DIR } from '../src/config';
import { loadAgentDefinitions, readAgentFiles } from '../src/runtime/agentDefs';
import { buildOptions, TOOL_STATUS } from '../src/runtime/runAgent';
import { createNutritionServer, toolName, type ToolContext } from '../src/tools/nutritionServer';

const ctx: ToolContext = { userId: 'nadie', isAdmin: false, turnId: 'turno-contrato', timezone: 'Europe/Madrid', photos: new Map(), artifacts: [], studiedCorrections: [] };
const { tools, toolNames } = createNutritionServer(ctx);
const BUILTIN = ['Agent', 'Read', 'Skill', 'WebSearch', 'WebFetch'];
const MESSAGES = ['1 plátano', 'eran 150 g de arroz', '¿cómo voy hoy?', '¿estoy progresando en el gimnasio?', 'x'.repeat(400)];

describe('lo que nombran los agentes existe', () => {
  it('están los cinco agentes, con descripción y prompt', async () => {
    const agents = await readAgentFiles();
    expect(agents.map((a) => a.name).sort()).toEqual(['food-research', 'food-vision', 'learning-memory', 'nutrition-coach', 'orchestrator']);
    for (const a of agents) {
      expect(a.description.length, a.name).toBeGreaterThan(20);
      expect(a.prompt.length, a.name).toBeGreaterThan(200);
    }
  });

  it('cada herramienta de un agente es una de las propias o una de las cinco permitidas del SDK', async () => {
    for (const a of await readAgentFiles()) {
      for (const t of a.tools) expect(toolNames.includes(t) || BUILTIN.includes(t), `${a.name}: ${t}`).toBe(true);
    }
  });

  it('ninguna herramienta propia queda huérfana: todas las usa algún agente', async () => {
    const used = new Set((await readAgentFiles()).flatMap((a) => a.tools));
    expect(toolNames.filter((t) => !used.has(t))).toEqual([]);
  });

  it('cada herramienta tiene su etiqueta para el «pensando…» del chat y una descripción', () => {
    for (const t of tools) {
      expect(TOOL_STATUS[t.name], t.name).toBeTruthy();
      expect(t.description.length, t.name).toBeGreaterThan(30);
    }
    expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length);
  });

  it('cada skill nombrada existe y cada skill del workspace la usa alguien', async () => {
    const agents = await readAgentFiles();
    const named = new Set(agents.flatMap((a) => a.skills));
    const onDisk = readdirSync(SKILLS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    for (const s of named) expect(existsSync(path.join(SKILLS_DIR, s, 'SKILL.md')), s).toBe(true);
    // El orquestador (hilo principal) las recibe todas: las suyas basta con que las nombre en su texto.
    const prompts = agents.map((a) => a.prompt).join(' ');
    expect(onDisk.filter((s) => !named.has(s) && !prompts.includes(s))).toEqual([]);
  });

  it('cada agente que se evalúa tiene su rúbrica, y está la del meta-juez', () => {
    for (const a of ['orchestrator', 'food-vision', 'nutrition-coach', 'learning-memory', 'meta-judge']) {
      expect(existsSync(path.join(RUBRICS_DIR, `${a}.md`)), a).toBe(true);
    }
  });
});

describe('permisos: cada agente, lo justo', () => {
  it('nadie tiene Bash, Write ni Edit; la red es solo de food-research', async () => {
    for (const a of await readAgentFiles()) {
      for (const banned of ['Bash', 'Write', 'Edit', 'NotebookEdit']) expect(a.tools, a.name).not.toContain(banned);
      const net = a.tools.some((t) => t === 'WebSearch' || t === 'WebFetch');
      expect(net, a.name).toBe(a.name === 'food-research');
    }
  });

  it('solo el orquestador delega y solo él escribe comidas, ejercicio, suplementos y sueño', async () => {
    const writers = ['log_meal', 'delete_meal', 'log_workout', 'delete_workout', 'set_routine', 'log_supplement', 'log_sleep', 'set_goal', 'log_weight'].map(toolName);
    for (const a of await readAgentFiles()) {
      if (a.name === 'orchestrator') {
        expect(a.tools).toEqual(expect.arrayContaining(['Agent', ...writers]));
        continue;
      }
      expect(a.tools, a.name).not.toContain('Agent');
      for (const w of writers) expect(a.tools, `${a.name}: ${w}`).not.toContain(w);
    }
  });

  it('el coach y food-vision solo leen; proponer reglas es solo de learning-memory', async () => {
    const agents = await readAgentFiles();
    const of = (n: string) => agents.find((a) => a.name === n)!.tools.filter((t) => t.startsWith('mcp__')).map((t) => t.replace('mcp__nutrition__', ''));
    expect(of('nutrition-coach').every((t) => t.startsWith('get_') || t.startsWith('search_'))).toBe(true);
    expect(of('food-vision')).toEqual(['search_food']);
    expect(agents.filter((a) => a.tools.includes(toolName('propose_learning'))).map((a) => a.name)).toEqual(['learning-memory']);
  });

  it('el modelo viene de la configuración, no del fichero', async () => {
    const defs = await loadAgentDefinitions({ orchestrator: 'modelo-a', 'nutrition-coach': 'modelo-b' });
    expect(defs.orchestrator!.model).toBe('modelo-a');
    expect(defs['nutrition-coach']!.model).toBe('modelo-b');
    expect(defs['food-research']!.model).toBeUndefined(); // hereda el del orquestador
    expect(defs['nutrition-coach']!.skills).toEqual(['coaching-diario', 'coaching-entrenamiento']);
  });
});

describe('frenos de coste y de bucles', () => {
  it('ningún tipo de turno pasa de 16 vueltas y lo sencillo va con poco razonamiento', () => {
    for (const text of MESSAGES) {
      for (const photos of [0, 1]) {
        const plan = planTurn(text, photos);
        expect(plan.maxTurns, `${text.slice(0, 20)} / ${photos}`).toBeLessThanOrEqual(16);
        expect(plan.maxTurns).toBeGreaterThanOrEqual(8);
      }
    }
    expect(planTurn('1 plátano', 0).effort).toBe('low');
    expect(planTurn('¿estoy progresando en el gimnasio?', 0).kind).toBe('coach');
  });

  it('el tope de gasto por turno existe y es pequeño', () => {
    expect(TURN_BUDGET_USD).toBeGreaterThan(0);
    expect(TURN_BUDGET_USD).toBeLessThanOrEqual(0.5);
  });

  it('las opciones del SDK llevan el tope de vueltas, el de gasto y nada de permisos abiertos', () => {
    const o = buildOptions({ label: 'prueba', model: 'm', prompt: 'p', maxBudgetUsd: TURN_BUDGET_USD, maxTurns: 10 } as Parameters<typeof buildOptions>[0]);
    expect(o).toMatchObject({ maxTurns: 10, maxBudgetUsd: TURN_BUDGET_USD, permissionMode: 'dontAsk', strictMcpConfig: true, persistSession: false, settingSources: [], tools: [], allowedTools: [] });
    expect(o.title).toBe('nutrition-prueba'); // sin llamada extra para titular la sesión
    expect(o.env).toMatchObject({ CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1', CLAUDE_CODE_DISABLE_BUNDLED_SKILLS: '1' });
    // Sin tope explícito hay uno por defecto: ningún agente corre sin límite de vueltas.
    expect(buildOptions({ label: 'x', model: 'm', prompt: 'p' } as Parameters<typeof buildOptions>[0]).maxTurns).toBe(20);
  });
});
