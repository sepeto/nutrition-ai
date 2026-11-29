'use client';
// Catálogo de ejercicios para el panel «Añadir ejercicio». Es estático (cambia solo cuando el chat estima un ejercicio
// nuevo), así que se pide una vez y se guarda: SWR sin repetir peticiones durante una hora y una copia en
// sessionStorage para que el panel abra al instante aunque la red vaya lenta. Si falla, reintenta solo dos veces con
// espera; solo entonces hay error (y botón de reintentar). `useRecents` es «lo que sueles hacer»: si falla, no se pinta.
import { useState } from 'react';
import useSWR from 'swr';
import type { ExerciseDTO, RecentExerciseDTO } from '@nutrition/shared';
import { fetcher } from './api';
import { clog } from './clientLog';

const KEY = '/api/exercise/catalog';
const STORE = 'ejercicio.catalogo.v12';
const RETRIES = 2;
const HOUR = 3600_000;

function stored(): ExerciseDTO[] | undefined {
  try {
    const list = JSON.parse(window.sessionStorage.getItem(STORE) ?? 'null') as unknown;
    return Array.isArray(list) && list.length > 0 ? (list as ExerciseDTO[]) : undefined;
  } catch {
    return undefined; // sin almacenamiento (modo privado) o copia rota: se pide a la API
  }
}

function store(list: ExerciseDTO[]) {
  try { window.sessionStorage.setItem(STORE, JSON.stringify(list)); } catch { /* sin almacenamiento: da igual */ }
}

/** Copia de esta sesión del navegador, leída una vez. */
let memo: ExerciseDTO[] | undefined;
const copy = () => (typeof window === 'undefined' ? undefined : (memo ??= stored()));

export interface CatalogState {
  catalog: ExerciseDTO[] | undefined;
  /** Ya no quedan reintentos y no hay ni copia: toca enseñar «Reintentar». */
  failed: boolean;
  retry: () => void;
}

export function useCatalog(): CatalogState {
  const [exhausted, setExhausted] = useState(false);
  const { data, mutate } = useSWR<ExerciseDTO[]>(KEY, fetcher, {
    fallbackData: copy(), keepPreviousData: true, dedupingInterval: HOUR, revalidateOnFocus: false, revalidateOnReconnect: false,
    // Con copia guardada no se vuelve a pedir al montar: el panel abre al instante.
    revalidateIfStale: !copy(),
    onSuccess: (list) => { memo = list; store(list); setExhausted(false); },
    onErrorRetry: (err, _key, _config, revalidate, { retryCount }) => {
      if (retryCount > RETRIES) {
        setExhausted(true);
        clog('warn', 'ejercicio: no se pudo cargar el catálogo', { error: err instanceof Error ? err.message : String(err), tries: retryCount });
        return;
      }
      setTimeout(() => void revalidate({ retryCount }), 700 * retryCount);
    },
  });
  return { catalog: data, failed: exhausted && !data, retry: () => { setExhausted(false); void mutate(); } };
}

/** Lo que la persona suele hacer, con su última cantidad. Sin datos o con error: lista vacía (la sección no se pinta). */
export function useRecents(): RecentExerciseDTO[] {
  const { data } = useSWR<RecentExerciseDTO[]>('/api/exercise/recent', fetcher, { keepPreviousData: true, errorRetryCount: 2 });
  return Array.isArray(data) ? data : [];
}
