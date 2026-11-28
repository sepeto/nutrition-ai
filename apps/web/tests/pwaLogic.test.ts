// Lógica pura de la PWA: en qué dispositivos se pueden activar los avisos y la conversión de la clave del servidor.
import { describe, expect, it } from 'vitest';
import { pushSupport, urlBase64ToBytes } from '../lib/pwaLogic';

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1';
const all = { hasServiceWorker: true, hasPushManager: true, hasNotification: true };

describe('avisos en este dispositivo', () => {
  it('Android y escritorio con las tres APIs: se puede, instalada o no', () => {
    expect(pushSupport({ ...all, userAgent: ANDROID, standalone: false })).toBe('ok');
    expect(pushSupport({ ...all, userAgent: ANDROID, standalone: true })).toBe('ok');
  });

  it('iPhone en una pestaña de Safari: primero hay que instalarla', () => {
    expect(pushSupport({ hasServiceWorker: true, hasPushManager: false, hasNotification: false, userAgent: IPHONE, standalone: false })).toBe('needs-install');
    expect(pushSupport({ ...all, userAgent: IPHONE, standalone: true })).toBe('ok');
  });

  it('sin alguna de las APIs no se ofrece (iPhone antiguo instalado, navegador sin push)', () => {
    expect(pushSupport({ ...all, hasPushManager: false, userAgent: IPHONE, standalone: true })).toBe('unsupported');
    expect(pushSupport({ ...all, hasServiceWorker: false, userAgent: ANDROID, standalone: false })).toBe('unsupported');
  });

  it('la clave pública «url-safe» sin relleno se convierte a sus bytes', () => {
    expect([...urlBase64ToBytes('AQID')]).toEqual([1, 2, 3]);
    expect([...urlBase64ToBytes('-_8')]).toEqual([251, 255]); // «-» y «_» son «+» y «/», y falta el «=»
    expect(urlBase64ToBytes('BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U')).toHaveLength(65);
  });
});
