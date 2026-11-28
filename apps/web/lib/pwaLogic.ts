// Lógica pura de la PWA (sin React ni navegador, para testearla): si este dispositivo puede recibir avisos y la
// conversión de la clave pública del servidor al formato que pide el navegador.

export interface PushEnv {
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  userAgent: string;
  /** La app está abierta desde su icono (instalada), no en una pestaña del navegador. */
  standalone: boolean;
}

/**
 * ¿Puede este dispositivo recibir avisos? En iPhone y iPad solo si la app está instalada en la pantalla de inicio
 * (iOS 16.4 o posterior): en una pestaña de Safari no existe la API, así que se pide instalarla antes.
 */
export function pushSupport(env: PushEnv): 'ok' | 'unsupported' | 'needs-install' {
  const ios = /iPhone|iPad|iPod/i.test(env.userAgent);
  if (ios && !env.standalone) return 'needs-install';
  return env.hasServiceWorker && env.hasPushManager && env.hasNotification ? 'ok' : 'unsupported';
}

/** Clave VAPID pública (base64 «url-safe») → bytes, que es lo que acepta `pushManager.subscribe`. */
export function urlBase64ToBytes(base64: string): Uint8Array {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
}
