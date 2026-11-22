// Logs de la aplicación: JSON estructurado (pino) a tres destinos a la vez.
//   · stdout        → lo que recoge Cloud Logging el día que se despliegue
//   · logs/app.log  → fichero local
//   · memoria       → últimas líneas, para la pestaña de observabilidad
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { Writable } from 'node:stream';
import pino from 'pino';

export interface LogLine {
  time: number;
  level: number;
  msg: string;
  [key: string]: unknown;
}

const MAX_LINES = 500;
const buffer: LogLine[] = [];

const memory = new Writable({
  write(chunk, _enc, done) {
    try {
      buffer.push(JSON.parse(String(chunk)) as LogLine);
      if (buffer.length > MAX_LINES) buffer.shift();
    } catch {
      /* línea no JSON: se ignora */
    }
    done();
  },
});

export function createLogger(projectRoot: string) {
  const dir = path.join(projectRoot, 'logs');
  mkdirSync(dir, { recursive: true });
  return pino(
    { level: process.env.LOG_LEVEL ?? 'info', base: undefined },
    pino.multistream([{ stream: process.stdout }, { stream: pino.destination({ dest: path.join(dir, 'app.log'), sync: false }) }, { stream: memory }]),
  );
}

const LEVELS: Record<string, number> = { debug: 20, info: 30, warn: 40, error: 50 };

/** Últimas líneas, de la más reciente a la más antigua, con nivel mínimo opcional. */
export function recentLogs(opts: { minLevel?: string; limit?: number } = {}): LogLine[] {
  const min = LEVELS[opts.minLevel ?? 'info'] ?? 30;
  return buffer.filter((l) => l.level >= min).slice(-(opts.limit ?? 200)).reverse();
}
