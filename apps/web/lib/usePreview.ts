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
  return e instanceof Error && e.message ? e.message : fallback;
}

const DELAY_MS = 220;

export interface PreviewState {
  data: ExercisePreviewDTO | null;
  loading: boolean;
  error: string;
  retry: () => void;
}

/** `entries`: cuerpo tal cual para la API. `refresh`: cualquier valor que, al cambiar, obliga a volver a pedir (p. ej. el peso). */
export function usePreview(entries: readonly object[], refresh: unknown = 0): PreviewState {
  const [data, setData] = useState<ExercisePreviewDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const body = JSON.stringify({ entries });

  useEffect(() => {
    if (body === '{"entries":[]}') {
      setData(null);
      setLoading(false);
      setError('');
      return;
    }
    let alive = true;
    setLoading(true);
    const timer = setTimeout(() => {
      send('POST', '/api/exercise/preview', JSON.parse(body))
        .then((d) => { if (alive) { setData(d as ExercisePreviewDTO); setError(''); } })
        .catch((e: unknown) => {
          if (!alive) return;
          setError(friendlyError(e, 'No se pudieron calcular las kcal'));
          clog('warn', 'ejercicio: falló la vista previa', { error: e instanceof Error ? e.message : String(e) });
        })
        .finally(() => { if (alive) setLoading(false); });
    }, DELAY_MS);
    return () => { alive = false; clearTimeout(timer); };
  }, [body, attempt, refresh]);

  return { data, loading, error, retry: () => setAttempt((a) => a + 1) };
}
