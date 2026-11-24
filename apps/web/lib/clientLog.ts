'use client';
// Logs del navegador → servidor (POST /api/client-log), para ver en Monitor → Aplicación lo que pasa en el móvil:
// errores de JavaScript, cortes de red en el chat, fallos del micrófono. Se agrupan y se mandan cada pocos segundos,
// o al instante con sendBeacon si la pestaña se va a segundo plano (que es justo cuando el móvil corta).
// Nunca lanzan: si no se pueden enviar, se pierden.

type Level = 'info' | 'warn' | 'error';
interface Entry { level: Level; msg: string; clientId?: string; data?: Record<string, unknown>; at: number }

const queue: Entry[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

/** Id corto para correlacionar: viaja como X-Request-Id y la API lo usa como reqId de sus logs. */
export const newClientId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`).replace(/-/g, '').slice(0, 16);

/** Contexto que ayuda a entender un corte: ¿había red?, ¿la app estaba a la vista? */
export const env = () => ({
  online: typeof navigator !== 'undefined' ? navigator.onLine : undefined,
  visible: typeof document !== 'undefined' ? document.visibilityState : undefined,
  conn: (navigator as Navigator & { connection?: { effectiveType?: string } }).connection?.effectiveType,
});

function flush(beacon = false) {
  clearTimeout(timer);
  timer = undefined;
  if (!queue.length) return;
  const body = JSON.stringify({ entries: queue.splice(0, 20) });
  try {
    if (beacon && navigator.sendBeacon?.('/api/client-log', new Blob([body], { type: 'application/json' }))) return;
    void fetch('/api/client-log', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => undefined);
  } catch {
    /* sin red: se pierde */
  }
  if (queue.length) timer = setTimeout(flush, 500);
}

export function clog(level: Level, msg: string, data?: Record<string, unknown>, clientId?: string) {
  if (typeof window === 'undefined') return;
  queue.push({ level, msg: msg.slice(0, 300), data: { ...env(), ...data }, clientId, at: Date.now() });
  if (queue.length > 200) queue.splice(0, queue.length - 200);
  if (level === 'error') flush();
  else timer ??= setTimeout(flush, 3000);
}

export const describeError = (e: unknown) => (e instanceof Error ? { errName: e.name, err: e.message } : { err: String(e) });

let installed = false;
/** Errores no capturados de toda la web. Se llama una vez desde la carcasa (app/page.tsx). */
export function installClientLogging() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (e) => clog('error', 'error de JavaScript', { err: e.message, where: `${e.filename}:${e.lineno}:${e.colno}`, stack: e.error instanceof Error ? e.error.stack?.slice(0, 1200) : undefined }));
  window.addEventListener('unhandledrejection', (e) => clog('error', 'promesa rechazada sin capturar', { ...describeError(e.reason), stack: e.reason instanceof Error ? e.reason.stack?.slice(0, 1200) : undefined }));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush(true));
  window.addEventListener('pagehide', () => flush(true));
  window.addEventListener('online', () => clog('info', 'el navegador recupera la red'));
  window.addEventListener('offline', () => clog('warn', 'el navegador se queda sin red'));
}
