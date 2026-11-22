// Inventario del harness leído del disco: qué agentes, skills, reglas y jueces hay AHORA.
// Lo usa la pestaña de observabilidad para enseñar con qué conocimiento está trabajando el agente.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { RUBRICS_DIR, RULES_DIR, SKILLS_DIR, agentMode } from './config';
import { traceBaseUrl } from './observability/tracer';
import { readAgentFiles } from './runtime/agentDefs';

const firstHeading = (md: string) => /^#\s+(.+)$/m.exec(md)?.[1] ?? '';

async function rules(kind: 'core' | 'learned') {
  const dir = path.join(RULES_DIR, kind);
  const files = (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.md'));
  return Promise.all(files.map(async (f) => ({ file: f, title: firstHeading(await readFile(path.join(dir, f), 'utf8')) || f })));
}

export async function describeHarness() {
  const skillDirs = await readdir(SKILLS_DIR).catch(() => []);
  const skills = await Promise.all(
    skillDirs.map(async (name) => {
      const { data } = matter(await readFile(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8'));
      return { name, description: String(data.description ?? '') };
    }),
  );
  return {
    mode: agentMode(),
    langfuse: traceBaseUrl(),
    agents: (await readAgentFiles()).map((a) => ({ name: a.name, description: a.description, tools: a.tools.map((t) => t.replace('mcp__nutrition__', '')), skills: a.skills })),
    skills,
    rules: { core: await rules('core'), learned: await rules('learned') },
    judges: (await readdir(RUBRICS_DIR)).filter((f) => f.endsWith('.md')).map((f) => f.replace('.md', '')),
  };
}
