// Rutas y modo del harness. Único sitio donde se decide dónde vive el "proyecto Claude Code" del agente.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const HARNESS_DIR = path.resolve(here, '..');
export const PROJECT_ROOT = path.resolve(HARNESS_DIR, '..');
/** cwd del SDK: aquí están CLAUDE.md y .claude/ (agentes, skills, reglas) que carga `settingSources: ['project']`. */
export const WORKSPACE_DIR = path.join(HARNESS_DIR, 'workspace');
export const AGENTS_DIR = path.join(WORKSPACE_DIR, '.claude', 'agents');
export const SKILLS_DIR = path.join(WORKSPACE_DIR, '.claude', 'skills');
export const RULES_DIR = path.join(WORKSPACE_DIR, '.claude', 'rules');
/** Única carpeta donde el backend escribe reglas (tras validarlas el usuario). */
export const LEARNED_RULES_DIR = path.join(RULES_DIR, 'learned');
export const RUBRICS_DIR = path.join(HARNESS_DIR, 'judges');

/** live = Claude real vía Agent SDK · mock = respuestas deterministas sin red (tests, desarrollo sin clave). */
export const agentMode = (): 'live' | 'mock' => (process.env.AGENT_MODE === 'mock' ? 'mock' : 'live');
