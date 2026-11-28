// Reglas puras de la caja del chat y de la recuperación tras un corte: sin React ni navegador, para poder testearlas con vitest.
import type { ChatMessageDTO, ChatStreamEvent } from '@nutrition/shared';

/** Formatos que admite la API (`isSupportedImage` en services). HEIC y compañía se avisan al adjuntar, no al enviar. */
export const SUPPORTED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const isSupportedPhotoType = (type: string) => SUPPORTED_PHOTO_TYPES.includes(type.toLowerCase());

/** El dictado se añade a lo escrito (con un espacio), nunca lo sustituye. */
export function appendDictation(prev: string, dictated: string): string {
  const t = dictated.trim();
  if (!t) return prev;
  return prev.trim() ? `${prev.trimEnd()} ${t}` : t;
}

/** ¿Enter envía? En el móvil (puntero grueso) Enter es salto de línea y se envía con ➤; en escritorio Enter envía y Mayús+Enter salta. */
export function enterSends(e: { key: string; shiftKey: boolean; isComposing?: boolean }, coarsePointer: boolean): boolean {
  return e.key === 'Enter' && !e.shiftKey && !e.isComposing && !coarsePointer;
}

export interface SendState {
  text: string;
  photos: { status: 'preparing' | 'ready' }[];
  /** Hay un mensaje en curso (burbuja provisional). */
  pending: boolean;
  /** Guardia síncrona contra el doble toque (useRef). */
  sending: boolean;
  /** El micrófono está preparando, grabando o transcribiendo. */
  recording: boolean;
}

/** Por qué no se puede enviar ahora mismo, o `null` si se puede. */
export function sendBlocker(s: SendState): null | 'empty' | 'busy' | 'recording' | 'preparing' {
  if (s.pending || s.sending) return 'busy';
  if (s.recording) return 'recording';
  if (s.photos.some((p) => p.status === 'preparing')) return 'preparing';
  if (!s.text.trim() && !s.photos.length) return 'empty';
  return null;
}

/**
 * Chips de «lo de siempre» sobre la caja. No deben estorbar: desaparecen en cuanto se escribe, se adjunta una foto,
 * se graba o hay un mensaje en curso. La lista ya viene ordenada del servidor (primero lo que encaja con la hora).
 */
export function usualChips<T>(usual: T[] | undefined, s: Pick<SendState, 'text' | 'photos' | 'pending' | 'recording'>, max = 5): T[] {
  if (!usual?.length || s.text.trim() || s.photos.length || s.pending || s.recording) return [];
  return usual.slice(0, max);
}

/**
 * Situación del turno en el historial tras un corte: `answered` = está el mensaje del usuario y una respuesta detrás;
 * `saved` = el mensaje llegó pero aún no hay respuesta; `missing` = ni rastro del mensaje.
 */
export function turnState(list: ChatMessageDTO[], known: Set<string>, text: string, hadPhotos: boolean): 'answered' | 'saved' | 'missing' {
  const fresh = list.filter((m) => !known.has(m.id));
  const mine = fresh.findIndex((m) => m.role === 'USER' && (m.text === text || (hadPhotos && m.photoUrls.length > 0)));
  if (mine < 0) return 'missing';
  return fresh.slice(mine + 1).some((m) => m.role === 'ASSISTANT') ? 'answered' : 'saved';
}

/** Un bloque SSE (`data: {...}`) → evento, o `null` si no es de datos o viene mal formado (trozo cortado, proxy…). */
export function parseSseBlock(block: string): ChatStreamEvent | null {
  if (!block.startsWith('data: ')) return null;
  try {
    return JSON.parse(block.slice(6)) as ChatStreamEvent;
  } catch {
    return null;
  }
}
