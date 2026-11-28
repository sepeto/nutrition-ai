'use client';
// Acceso a datos de la web: lectura con SWR, escritura con `send`, y refresco automático por eventos.
import { useEffect } from 'react';
import useSWR, { mutate } from 'swr';
import type { ChatStreamEvent } from '@nutrition/shared';
import { parseSseBlock } from './chatLogic';
import { clog, newClientId } from './clientLog';

/** Sesión caducada o cerrada en otro sitio: a la pantalla de entrada, recordando dónde estabas. */
function toLogin() {
  if (typeof window === 'undefined' || window.location.pathname === '/login') return;
  window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.hash)}`;
}

async function parse(res: Response) {
  if (res.status === 401) toLogin();
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Un 400 de validación trae `details` («entries.0.sets: Como mucho 30»): se enseña el primero, que dice qué corregir.
    const { error, details } = body as { error?: string; details?: string[] };
    const detail = Array.isArray(details) && details[0] ? String(details[0]).replace(/^[\w.]*:\s*/, '') : '';
    throw new Error(error ? (detail ? `${error}: ${detail}` : error) : `Error ${res.status}`);
  }
  return body;
}

export const fetcher = (url: string) => fetch(url).then(parse);

export const send = (method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: unknown) =>
  fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined }).then(parse);

/** «Lo de siempre»: registra ahora una comida igual a `mealId`, sin modelo. Un id por toque evita duplicados si se reintenta. */
export const repeatMeal = (mealId: string) => send('POST', `/api/meals/${mealId}/repeat`, { clientRequestId: newClientId() });

export type Me ={ id: string; name: string; email: string | null; isAdmin: boolean; timezone: string };

/** Usuario de la sesión. `isAdmin` decide si se ven Modelos y Monitor en Ajustes (la API lo exige igualmente). */
export function useMe() {
  return useSWR<{ user: Me }>('/api/auth/me', fetcher, { revalidateOnFocus: false }).data?.user;
}

export async function logout() {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
  // La copia para ver datos sin conexión es de quien tenía la sesión: al salir se borra.
  await clearOfflineCopy();
  window.location.href = '/login';
}

/** Borra lo guardado por el service worker para ver datos sin conexión (al cerrar sesión). */
export async function clearOfflineCopy() {
  try {
    if (typeof caches === 'undefined') return;
    await Promise.all((await caches.keys()).filter((k) => k.startsWith('nai-')).map((k) => caches.delete(k)));
  } catch { /* sin Cache Storage: nada que borrar */ }
}

/** Qué claves de SWR hay que revalidar ante cada tipo de cambio que anuncia el backend. */
const AFFECTED: Record<string, string[]> = {
  meals: ['/api/day', '/api/range', '/api/meals', '/api/efficacy', '/api/quality'],
  weights: ['/api/weights', '/api/profile', '/api/exercise/day'], // el peso cambia las kcal estimadas de la rutina de hoy
  goals: ['/api/day', '/api/goal', '/api/profile'],
  profile: ['/api/profile'],
  learnings: ['/api/learnings', '/api/harness'],
  settings: ['/api/settings'],
  runs: ['/api/runs', '/api/efficacy', '/api/usage', '/api/turns', '/api/evaluations'],
  chat: ['/api/chat/messages'],
  exercise: ['/api/day', '/api/exercise', '/api/profile'], // entrenar fuerza cambia la proteína sugerida
  wellbeing: ['/api/wellbeing'],
};

/** Revalida ya lo que depende de un tipo de cambio, sin esperar al aviso del backend (que puede tardar o no llegar). */
export const revalidate = (kind: string) => mutate((key) => typeof key === 'string' && (AFFECTED[kind] ?? []).some((p) => key.startsWith(p)));

/**
 * Escritura de la sección Ejercicio: como `send` y, al terminar, pide de nuevo el día y la semana. No toca el estado
 * local (los datos siguen viniendo del servidor); solo evita depender del canal de avisos para ver el cambio al momento.
 */
export const sendExercise = (method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: unknown) =>
  send(method, url, body).then((res) => { void revalidate('exercise'); return res; });

/**
 * Se suscribe al canal de cambios del backend. Cualquier escritura (desde el chat, el dashboard o un
 * agente en segundo plano) refresca los datos afectados en todas las pestañas a la vez.
 */
export function useLiveRefresh() {
  useEffect(() => {
    const source = new EventSource('/api/events');
    source.onmessage = (e) => {
      const prefixes = AFFECTED[(JSON.parse(e.data) as { kind: string }).kind] ?? [];
      void mutate((key) => typeof key === 'string' && prefixes.some((p) => key.startsWith(p)));
    };
    // Plan B: algunos túneles (p. ej. el temporal de Cloudflare) retienen este canal y nunca llega a abrirse.
    // Si a los 6 s no ha abierto, se refresca todo cada 15 s mientras la app esté a la vista.
    let opened = false;
    let drops = 0;
    let poll: ReturnType<typeof setInterval> | undefined;
    source.onopen = () => {
      // Al reconectar tras un corte se han podido perder avisos (p. ej. la respuesta del chat): se refresca todo.
      if (opened) void mutate(() => true);
      opened = true;
      clearInterval(poll);
    };
    source.onerror = () => {
      if (opened && ++drops <= 20) clog('info', 'canal de avisos cortado; el navegador reintenta', { drops });
    };
    const fallback = setTimeout(() => {
      if (!opened) poll = setInterval(() => document.visibilityState === 'visible' && void mutate(() => true), 15000);
    }, 6000);
    return () => {
      clearTimeout(fallback);
      clearInterval(poll);
      source.close();
    };
  }, []);
}

/** Fallo del chat con la fase en la que ocurrió: `send` = no llegó a responder el servidor; `stream` = se cortó a mitad. */
export class ChatNetworkError extends Error {
  constructor(readonly phase: 'send' | 'stream' | 'http', message: string, readonly status?: number) {
    super(message);
  }
}

/**
 * Envía un mensaje de chat y va entregando los eventos SSE de la respuesta. `clientId` viaja como X-Request-Id:
 * es el reqId de todas las líneas de log del servidor para este turno.
 */
export async function streamChat(text: string, photos: Blob[], onEvent: (e: ChatStreamEvent) => void, clientId?: string): Promise<void> {
  const form = new FormData();
  form.append('text', text);
  photos.forEach((p, i) => form.append('photos', p, `foto-${i}.jpg`));
  let res: Response;
  try {
    res = await fetch('/api/chat', { method: 'POST', body: form, headers: clientId ? { 'x-request-id': clientId } : undefined });
  } catch (e) {
    throw new ChatNetworkError('send', e instanceof Error ? e.message : String(e));
  }
  if (res.status === 401) toLogin();
  if (!res.ok || !res.body) throw new ChatNetworkError('http', ((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'No se pudo enviar el mensaje', res.status);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let gotDone = false;
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try {
      chunk = await reader.read();
    } catch (e) {
      throw new ChatNetworkError('stream', e instanceof Error ? e.message : String(e));
    }
    const { done, value } = chunk;
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';
    for (const c of chunks) {
      // Un trozo mal formado (corte a mitad, proxy) no rompe el bucle: se salta y la recuperación hace el resto.
      const ev = parseSseBlock(c);
      if (!ev) {
        if (c.startsWith('data: ')) clog('warn', 'chat: trozo SSE mal formado, se ignora', { bytes: c.length }, clientId);
        continue;
      }
      if (ev.type === 'done' || ev.type === 'error') gotDone = true;
      onEvent(ev);
    }
  }
  // El flujo terminó sin `done` ni `error`: la conexión se cerró antes de tiempo (proxy, red o servidor reiniciado).
  if (!gotDone) throw new ChatNetworkError('stream', 'la respuesta se cortó antes de terminar');
}

/** Reduce una foto del móvil (a menudo 4-12 MB) a un JPEG de 1600 px de lado mayor: sube antes y cuesta menos tokens. */
export async function shrinkImage(file: File, maxSide = 1600): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('sin imagen'))), 'image/jpeg', 0.85));
  } catch {
    return file; // si el navegador no puede decodificarla, se envía tal cual y decide el backend
  }
}
