'use client';
// Aviso breve al pie de la pantalla, con una acción opcional («Deshacer»). Sustituye a los diálogos de confirmación:
// la acción se hace al momento y durante unos segundos se puede deshacer. `toast()` se llama desde cualquier
// componente; `ToastHost` (montado una vez en page.tsx) lo pinta. Solo hay un aviso a la vez: el nuevo sustituye al anterior.
import { useSyncExternalStore } from 'react';

export interface ToastOptions {
  /** Etiqueta y función de la acción (p. ej. «Deshacer»). Si falla, el aviso enseña el error. */
  action?: { label: string; run: () => Promise<unknown> | void };
  /** Milisegundos que dura a la vista. */
  ms?: number;
  kind?: 'info' | 'error';
}
interface ToastState extends ToastOptions { id: number; text: string }

let current: ToastState | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let nextId = 1;
const listeners = new Set<() => void>();

function set(next: ToastState | null) {
  current = next;
  clearTimeout(timer);
  if (next) timer = setTimeout(() => set(null), next.ms ?? (next.action ? 7000 : 3500));
  listeners.forEach((l) => l());
}

export function toast(text: string, options: ToastOptions = {}) {
  set({ id: nextId++, text, ...options });
}
/** Aviso de fallo de una escritura, con el mensaje del servidor si lo trae. */
export const toastError = (e: unknown, fallback: string) =>
  toast(e instanceof Error && e.message && e.message !== 'Error interno' ? e.message : `${fallback}. Vuelve a intentarlo.`, { kind: 'error', ms: 6000 });

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function ToastHost() {
  const t = useSyncExternalStore(subscribe, () => current, () => null);
  if (!t) return null;
  const run = async () => {
    const action = t.action;
    set(null);
    try {
      await action?.run();
    } catch (e) {
      toastError(e, 'No se pudo deshacer');
    }
  };
  return (
    <div className="ex-scope pointer-events-none fixed inset-x-0 bottom-[calc(74px+env(safe-area-inset-bottom))] z-50 flex justify-center px-3 md:bottom-6">
      <div key={t.id} role={t.kind === 'error' ? 'alert' : 'status'} aria-live={t.kind === 'error' ? 'assertive' : 'polite'}
        className="toast pointer-events-auto flex min-h-12 w-full max-w-[440px] items-center gap-2 rounded-2xl bg-ink py-1 pl-4 pr-1.5 text-[14px] text-page shadow-xl">
        <span className="min-w-0 flex-1 py-1.5">{t.kind === 'error' && <b>No se pudo. </b>}{t.text}</span>
        {t.action && <button type="button" className="min-h-10 flex-none rounded-xl px-3 font-bold underline underline-offset-2" onClick={() => void run()}>{t.action.label}</button>}
        <button type="button" className="grid h-10 w-10 flex-none place-items-center rounded-xl text-[18px]" onClick={() => set(null)} aria-label="Cerrar el aviso"><span aria-hidden>×</span></button>
      </div>
    </div>
  );
}
