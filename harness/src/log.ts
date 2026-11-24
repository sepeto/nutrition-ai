// Logger del harness. Por defecto escribe en consola; la API le inyecta el suyo (pino) al arrancar, así los fallos de
// agentes, jueces y trazas acaban en logs/app.log y en Monitor → Aplicación junto al resto, y no solo en `docker logs`.
export interface HarnessLogger {
  info(obj: object, msg: string): void;
  warn(obj: object, msg: string): void;
  error(obj: object, msg: string): void;
}

const consoleLogger: HarnessLogger = {
  info: (o, m) => console.log(m, JSON.stringify(o)),
  warn: (o, m) => console.warn(m, JSON.stringify(o)),
  error: (o, m) => console.error(m, JSON.stringify(o)),
};

let current: HarnessLogger = consoleLogger;

export function setHarnessLogger(logger: HarnessLogger): void {
  current = logger;
}

export const hlog: HarnessLogger = {
  info: (o, m) => current.info({ src: 'harness', ...o }, m),
  warn: (o, m) => current.warn({ src: 'harness', ...o }, m),
  error: (o, m) => current.error({ src: 'harness', ...o }, m),
};

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
