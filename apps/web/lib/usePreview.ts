'use client';
// Vista previa en vivo de unas entradas de ejercicio: pide a `POST /api/exercise/preview` las kcal y los músculos
// (la web no calcula) con un pequeño retardo para no mandar una petición por cada toque. Mientras llega la respuesta
// se conserva la anterior (sin saltos) y `loading` lo indica. También el mensaje de error legible de una petición.
import { useEffect, useState } from 'react';
import type { ExercisePreviewDTO } from '@nutrition/shared';
import { send } from './api';
import { clog } from './clientLog';

/** Mensaje para la persona cuando una petición falla: sin conexión, o lo que diga el servidor. */
export function friendlyError(e: unknown, fallback = 'No se pudo completar'): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'Sin conexión. Comprueba la red y vuelve a intentarlo.';
  if (e instanceof TypeError) return 'No se pudo conectar con el servidor.';
  // «Error interno» es el 500 genérico del servidor (p. ej. la base de datos saturada un momento): a la persona no le dice nada.
  if (e instanceof Error && e.message === 'Error interno') return `${fallback}. Vuelve a intentarlo.`;
  return e instanceof Error && e.message ? e.message : fallback;
}

const DELAY_MS = 220;
/** Reintentos automáticos de la vista previa antes de enseñar un error (un fallo suelto del servidor no debe verse). */
const RETRY_WAITS_MS = [600, 1500];

export interface PreviewState {
  data: ExercisePreviewDTO | null;
  loading: boolean;
  error: string;
  retry: () => void;
}

/**
 * `entries`: cuerpo tal cual para la API. `refresh`: cualquier valor que, al cambiar, obliga a volver a pedir (p. ej. el
 * peso). `workoutId`: si se añade a una sesión que ya existe, la API calcula con el peso de ESA sesión.
 */
export function usePreview(entries: readonly object[], refresh: unknown = 0, workoutId?: string): PreviewState {
  const [data, setData] = useState<ExercisePreviewDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const body = JSON.stringify({ entries, ...(workoutId ? { workoutId } : {}) });

  useEffect(() => {
    if (entries.length === 0) {
      setData(null);
      setLoading(false);
      setError('');
      return;
    }
    let alive = true;
    setLoading(true);
    let timer: ReturnType<typeof setTimeout>;
    const ask = (tries: number) => {
      send('POST', '/api/exercise/preview', JSON.parse(body))
        .then((d) => { if (alive) { setData(d as ExercisePreviewDTO); setError(''); setLoading(false); } })
        .catch((e: unknown) => {
          if (!alive) return;
          const wait = RETRY_WAITS_MS[tries];
          // Un 4xx (cantidad fuera de rango) no mejora reintentando: se enseña ya, con el mensaje del servidor.
          const worthRetrying = e instanceof TypeError || (e instanceof Error && e.message === 'Error interno');
          if (wait !== undefined && worthRetrying) { timer = setTimeout(() => ask(tries + 1), wait); return; }
          setError(friendlyError(e, 'No se pudieron calcular las kcal'));
          setLoading(false);
          clog('warn', 'ejercicio: falló la vista previa', { error: e instanceof Error ? e.message : String(e), tries: tries + 1 });
        });
    };
    timer = setTimeout(() => ask(0), DELAY_MS);
    return () => { alive = false; clearTimeout(timer); };
  }, [body, attempt, refresh]);

  return { data, loading, error, retry: () => setAttempt((a) => a + 1) };
}
