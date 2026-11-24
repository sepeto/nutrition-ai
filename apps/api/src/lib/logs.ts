// Logs de la aplicación: JSON estructurado (pino) a tres destinos a la vez.
//   · stdout        → `docker logs` (y Cloud Logging el día que se use)
//   · logs/app.log  → fichero persistente; al pasar de 20 MB se rota a app.log.1 al arrancar
//   · memoria       → últimas 5.000 líneas para Monitor → Aplicación. Al arrancar se rellena con la cola del
//                     fichero, así un reinicio o un despliegue no borra lo que pasó justo antes.
// Cada línea lleva `reqId` (el mismo id que generó el navegador, ver app.ts) y `src`: api | web | harness.
import { existsSync, mkdirSync, openSync, readSync, renameSync, statSync, closeSync } from 'node:fs';
import path from 'node:path';
import { Writable } from 'node:stream';
import pino from 'pino';

export interface LogLine {
  time: number;
  level: number;
  msg: string;
  [key: string]: unknown;
}

const MAX_LINES = 5000;
const ROTATE_BYTES = 20 * 1024 * 1024;
const PRELOAD_BYTES = 2 * 1024 * 1024;
const buffer: LogLine[] = [];

function push(line: LogLine) {
  buffer.push(line);
  if (buffer.length > MAX_LINES) buffer.splice(0, buffer.length - MAX_LINES);
}

const memory = new Writable({
  write(chunk, _enc, done) {
    try {
      push(JSON.parse(String(chunk)) as LogLine);
    } catch {
      /* línea no JSON: se ignora */
    }
    done();
  },
});

/** Lee la cola del fichero (último par de MB) para que el panel no arranque vacío. */
function preload(file: string) {
  if (!existsSync(file)) return;
  const size = statSync(file).size;
  const len = Math.min(size, PRELOAD_BYTES);
  const fd = openSync(file, 'r');
  try {
    const buf = Buffer.alloc(len);
    readSync(fd, buf, 0, len, size - len);
    const lines = buf.toString('utf8').split('\n');
    if (size > len) lines.shift(); // la primera puede venir cortada
    for (const l of lines) {
      if (!l.trim()) continue;
      try {
        push(JSON.parse(l) as LogLine);
      } catch {
        /* nada */
      }
    }
  } finally {
    closeSync(fd);
  }
}

export function createLogger(projectRoot: string) {
  const dir = path.join(projectRoot, 'logs');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'app.log');
  if (existsSync(file) && statSync(file).size > ROTATE_BYTES) renameSync(file, `${file}.1`);
  preload(file);
  return pino(
    { level: process.env.LOG_LEVEL ?? 'info', base: undefined },
    pino.multistream([{ stream: process.stdout }, { stream: pino.destination({ dest: file, sync: false }) }, { stream: memory }]),
  );
}

const LEVELS: Record<string, number> = { debug: 20, info: 30, warn: 40, error: 50 };

export interface LogQuery {
  minLevel?: string;
  limit?: number;
  /** api | web | harness. Las líneas sin `src` son de la API. */
  src?: string;
  /** Solo las de una petición o turno: filtra por reqId o turnId. */
  id?: string;
  /** Texto libre: busca en toda la línea. */
  q?: string;
  /** Ocultar las líneas `http` (una por petición) para ver solo lo que cuenta algo. */
  noHttp?: boolean;
}

/** Últimas líneas que cumplen el filtro, de la más reciente a la más antigua. */
export function recentLogs(opts: LogQuery = {}): LogLine[] {
  const min = LEVELS[opts.minLevel ?? 'info'] ?? 30;
  const q = opts.q?.toLowerCase();
  const out: LogLine[] = [];
  for (let i = buffer.length - 1; i >= 0 && out.length < (opts.limit ?? 200); i--) {
    const l = buffer[i]!;
    if (l.level < min) continue;
    if (opts.noHttp && l.msg === 'http') continue;
    if (opts.src && (l.src ?? 'api') !== opts.src) continue;
    if (opts.id && l.reqId !== opts.id && l.turnId !== opts.id && l.clientId !== opts.id) continue;
    if (q && !JSON.stringify(l).toLowerCase().includes(q)) continue;
    out.push(l);
  }
  return out;
}
