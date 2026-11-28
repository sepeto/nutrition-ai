'use client';
// Lo que hace de la web una app instalable: registra el service worker (public/sw.js: uso sin conexión y avisos), avisa
// cuando no hay conexión y expone lo necesario para activar los avisos en este dispositivo y para «Instalar app».
import { useEffect, useState, useSyncExternalStore } from 'react';
import { clog } from '@/lib/clientLog';
import { pushSupport, urlBase64ToBytes } from '@/lib/pwaLogic';

/** Registra el service worker una vez. Sin soporte (o en http que no sea localhost) no hace nada. */
export function usePwa() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch((e: unknown) => clog('warn', 'service worker: no se pudo registrar', { err: e instanceof Error ? e.message : String(e) }));
  }, []);
}

const subscribeOnline = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};
/** ¿Hay conexión? (lo que dice el navegador; en el servidor, sí). */
export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

/** Franja fija bajo la cabecera mientras no hay conexión. */
export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="border-b border-line bg-surface2 px-4 py-1.5 text-center text-[12.5px] text-ink2" role="status">
      <b className="text-ink">Sin conexión.</b> Ves lo último que se cargó; para registrar algo nuevo hace falta conexión.
    </div>
  );
}

export type PushDevice = 'loading' | 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on';

/** Estado de los avisos EN ESTE DISPOSITIVO y cómo activarlos o apagarlos. Devuelve la suscripción para mandarla a la API. */
export function usePushDevice() {
  const [state, setState] = useState<PushDevice>('loading');
  const [endpoint, setEndpoint] = useState<string | null>(null);

  const refresh = async () => {
    const support = pushSupport({
      hasServiceWorker: 'serviceWorker' in navigator, hasPushManager: 'PushManager' in window, hasNotification: 'Notification' in window,
      userAgent: navigator.userAgent, standalone: window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
    });
    if (support !== 'ok') return setState(support);
    if (Notification.permission === 'denied') return setState('denied');
    const registration = await navigator.serviceWorker.ready;
    const current = await registration.pushManager.getSubscription();
    setEndpoint(current?.endpoint ?? null);
    setState(current && Notification.permission === 'granted' ? 'on' : 'off');
  };
  useEffect(() => {
    void refresh().catch(() => setState('unsupported'));
  }, []);

  /** Pide permiso y suscribe. Devuelve la suscripción en JSON (endpoint + claves), o null si la persona dijo que no. */
  const enable = async (publicKey: string): Promise<PushSubscriptionJSON | null> => {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      setState(permission === 'denied' ? 'denied' : 'off');
      return null;
    }
    const registration = await navigator.serviceWorker.ready;
    const subscription = (await registration.pushManager.getSubscription())
      ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(publicKey) as BufferSource }));
    setEndpoint(subscription.endpoint);
    setState('on');
    return subscription.toJSON();
  };

  /** Apaga los avisos en este dispositivo. Devuelve el endpoint que había, para borrarlo en la API. */
  const disable = async (): Promise<string | null> => {
    const registration = await navigator.serviceWorker.ready;
    const current = await registration.pushManager.getSubscription();
    await current?.unsubscribe();
    setEndpoint(null);
    setState('off');
    return current?.endpoint ?? null;
  };

  return { state, endpoint, enable, disable };
}

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

/** «Instalar app»: Android y escritorio ofrecen un diálogo propio; `install` lo abre. En iPhone no existe (se hace a mano). */
export function useInstallPrompt() {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setInstalled(window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallEvent);
    };
    const onInstalled = () => { setInstalled(true); setEvent(null); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);
  const install = async () => {
    if (!event) return;
    await event.prompt();
    await event.userChoice;
    setEvent(null);
  };
  return { canInstall: Boolean(event), installed, install };
}
