// Los agentes se definen en Markdown (workspace/.claude/agents/*.md), como en cualquier proyecto de
// Claude Code. Aquí se leen y se convierten en AgentDefinition del SDK, inyectando el MODELO que el
// usuario eligió en el panel (el fichero define el qué; la configuración, con qué modelo).
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import type { AgentDefinition } from '@anthropic-ai/claude-agent-sdk';
import { AGENTS_DIR } from '../config';

const list = (v: unknown): string[] | undefined =>
  typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : Array.isArray(v) ? v.map(String) : undefined;

export interface AgentFile {
  name: string;
  description: string;
  tools: string[];
  skills: string[];
  /** Razonamiento propio del agente (frontmatter `effort`). Sin él, hereda el del agente que lo llama. */
  effort?: Effort;
  /** Tope de vueltas del agente cuando trabaja como subagente (frontmatter `maxTurns`). */
  maxTurns?: number;
  prompt: string;
}

export type Effort = 'low' | 'medium' | 'high';
const EFFORTS: Effort[] = ['low', 'medium', 'high'];

export async function readAgentFiles(): Promise<AgentFile[]> {
  const files = (await readdir(AGENTS_DIR)).filter((f) => f.endsWith('.md'));
  return Promise.all(
    files.map(async (file) => {
      const { data, content } = matter(await readFile(path.join(AGENTS_DIR, file), 'utf8'));
      return {
        name: String(data.name ?? path.basename(file, '.md')),
        description: String(data.description ?? ''),
        tools: list(data.tools) ?? [],
        skills: list(data.skills) ?? [],
        effort: EFFORTS.includes(data.effort) ? (data.effort as Effort) : undefined,
        maxTurns: Number.isInteger(data.maxTurns) && data.maxTurns > 0 ? (data.maxTurns as number) : undefined,
        prompt: content.trim(),
      };
    }),
  );
}

/**
 * Definiciones listas para `query({ options: { agents } })`, con el modelo configurado para cada una.
 * `effortOverride` (solo evals) sustituye el razonamiento del frontmatter para comparar variantes.
 */
export async function loadAgentDefinitions(models: Record<string, string>, effortOverride: Record<string, Effort> = {}): Promise<Record<string, AgentDefinition>> {
  const defs: Record<string, AgentDefinition> = {};
  for (const a of await readAgentFiles()) {
    defs[a.name] = {
      description: a.description,
      prompt: a.prompt,
      tools: a.tools,
      ...(a.skills.length ? { skills: a.skills } : {}),
      ...(models[a.name] ? { model: models[a.name] } : {}),
      ...((effortOverride[a.name] ?? a.effort) ? { effort: effortOverride[a.name] ?? a.effort } : {}),
      ...(a.maxTurns ? { maxTurns: a.maxTurns } : {}),
    };
  }
  return defs;
}
