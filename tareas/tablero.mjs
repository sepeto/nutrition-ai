// Mini Jira del proyecto: lee las tareas (tareas/NUT-*.md), calcula RICE y genera tareas/tablero.html y tareas/INDICE.md.
//   npm run tareas                         → regenera el tablero
//   npm run tareas -- lista                → tabla en consola, ordenada por RICE
//   npm run tareas -- siguiente-id         → próximo id libre (NUT-0xx)
//   npm run tareas -- mover NUT-003 en-curso
//   npm run tareas -- cerrar NUT-003 "Resultado medido…"
// Estados: backlog · siguiente · en-curso · hecho · descartada. Cada cambio de estado regenera el tablero.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ESTADOS = ['backlog', 'siguiente', 'en-curso', 'hecho', 'descartada'];
const today = () => new Date().toISOString().slice(0, 10);

function load() {
  return readdirSync(DIR).filter((f) => /^NUT-\d+.*\.md$/.test(f)).sort().map((file) => {
    const { data, content } = matter(readFileSync(path.join(DIR, file), 'utf8'));
    const sec = (name) => (new RegExp(`## ${name}\\s*\\n([\\s\\S]*?)(?=\\n## |$)`).exec(content)?.[1] ?? '').trim();
    const r = data.rice ?? {};
    const score = r.effort ? Math.round(((r.reach * r.impact * r.confidence) / r.effort) * 10) / 10 : 0;
    return { file, ...data, rice: { ...r, score }, que: sec('Qué'), porque: sec('Por qué'), esperado: sec('Resultado esperado'), resultado: sec('Resultado') };
  });
}

function setField(id, field, value) {
  const t = load().find((x) => x.id === id);
  if (!t) throw new Error(`No existe ${id}`);
  const p = path.join(DIR, t.file);
  const src = readFileSync(p, 'utf8');
  writeFileSync(p, src.replace(new RegExp(`^${field}:.*$`, 'm'), `${field}: ${value}`));
  return p;
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const md = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\n\n+/g, '</p><p>');

function build() {
  const tasks = load();
  const html = readFileSync(path.join(DIR, 'tablero.template.html'), 'utf8')
    .replace('__DATA__', JSON.stringify(tasks.map((t) => ({ ...t, que: md(t.que), porque: md(t.porque), esperado: md(t.esperado), resultado: md(t.resultado) }))).replace(/</g, '\\u003c'))
    .replace('__FECHA__', today());
  writeFileSync(path.join(DIR, 'tablero.html'), html);
  writeFileSync(path.join(DIR, 'INDICE.md'), index(tasks));
  return tasks;
}

/** Índice en Markdown (tareas/INDICE.md): una línea por tarea, abiertas por RICE y cerradas por fecha. Se genera; no se edita. */
function index(tasks) {
  const cell = (s) => String(s ?? '').replace(/\|/g, '\\|');
  const link = (t) => `[${t.id}](${encodeURI(t.file)})`;
  const date = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d ?? ''));
  const open = (estado) => tasks.filter((t) => t.estado === estado).sort((a, b) => b.rice.score - a.rice.score);
  const table = (rows) => ['| Tarea | Título | Área | Impacto | Esfuerzo | RICE |', '|---|---|---|---|---|---|',
    ...rows.map((t) => `| ${link(t)} | ${cell(t.titulo)} | ${t.area} | ${t.impacto} | ${t.esfuerzo} | ${t.rice.score} |`)].join('\n');
  const out = ['# Índice de tareas', '',
    `Generado por \`npm run tareas\` el ${today()}; **no se edita a mano**. El detalle de cada tarea está en su fichero.`,
    'Lo que aún no es una tarea (deseos sin definir) vive en [docs/OBJETIVOS.md](../docs/OBJETIVOS.md).', ''];
  for (const [estado, titulo] of [['en-curso', 'En curso'], ['siguiente', 'Siguiente'], ['backlog', 'Backlog']]) {
    const rows = open(estado);
    out.push(`## ${titulo} (${rows.length})`, '', rows.length ? table(rows) : '_Nada._', '');
  }
  const done = tasks.filter((t) => t.estado === 'hecho').sort((a, b) => date(b.cerrada).localeCompare(date(a.cerrada)));
  out.push(`## Hecho (${done.length})`, '', ...done.map((t) => `- ${link(t)} · ${date(t.cerrada)} · ${t.titulo}`), '');
  const dropped = tasks.filter((t) => t.estado === 'descartada');
  if (dropped.length) out.push(`## Descartadas (${dropped.length})`, '', ...dropped.map((t) => `- ${link(t)} · ${t.titulo}`), '');
  return out.join('\n');
}

const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
  const t = build();
  console.log(`tareas/tablero.html · ${t.length} tareas · ${ESTADOS.map((e) => `${e}: ${t.filter((x) => x.estado === e).length}`).join(' · ')}`);
} else if (cmd === 'lista') {
  for (const t of load().filter((x) => !['hecho', 'descartada'].includes(x.estado)).sort((a, b) => b.rice.score - a.rice.score)) {
    console.log(`${t.id}  RICE ${String(t.rice.score).padStart(5)}  ${t.estado.padEnd(10)} ${t.impacto.padEnd(6)} ${t.esfuerzo.padEnd(3)} ${t.titulo}`);
  }
} else if (cmd === 'siguiente-id') {
  const max = Math.max(0, ...load().map((t) => Number(t.id.slice(4))));
  console.log(`NUT-${String(max + 1).padStart(3, '0')}`);
} else if (cmd === 'mover') {
  const [id, estado] = args;
  if (!ESTADOS.includes(estado)) throw new Error(`Estado no válido. Usa: ${ESTADOS.join(', ')}`);
  setField(id, 'estado', estado);
  if (estado === 'hecho') setField(id, 'cerrada', today());
  build();
  console.log(`${id} → ${estado}`);
} else if (cmd === 'cerrar') {
  const [id, resultado] = args;
  if (!resultado) throw new Error('Falta el resultado');
  const p = setField(id, 'estado', 'hecho');
  setField(id, 'cerrada', today());
  writeFileSync(p, readFileSync(p, 'utf8').replace(/## Resultado\s*\n[\s\S]*$/, `## Resultado\n\n${resultado}\n`));
  build();
  console.log(`${id} → hecho`);
} else {
  console.error('Uso: npm run tareas [-- lista | siguiente-id | mover <id> <estado> | cerrar <id> "<resultado>"]');
  process.exit(1);
}
