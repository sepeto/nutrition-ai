// Reglas puras del micrófono (sin React ni navegador, para testearlas con vitest): qué micro abrir cuando hay
// un Bluetooth conectado, qué significa soltar el botón y qué decirle al usuario cuando una nota vuelve vacía.

export interface InputDevice {
  deviceId: string;
  label: string;
}

const BLUETOOTH = /bluetooth|hands-?free|manos libres|\bsco\b|airpods|buds/i;
const BUILT_IN = /speakerphone|altavoz|built-?in|integrad|internal|interno/i;
const PSEUDO = new Set(['default', 'communications']);

/**
 * Con un auricular o manos libres Bluetooth conectado, el navegador graba por él en calidad de llamada (8 kHz) y
 * la transcripción sale vacía o inventada. Devuelve el micro del propio teléfono para abrirlo a propósito, o `null`
 * si no hay Bluetooth a la vista (o no se sabe cuál es el del teléfono) y vale el micro por defecto.
 * Las etiquetas solo existen después de dar permiso: antes, todas vienen vacías y esto devuelve `null`.
 */
export function pickBuiltInMic(devices: InputDevice[]): string | null {
  const named = devices.filter((d) => d.label && !PSEUDO.has(d.deviceId));
  if (!named.some((d) => BLUETOOTH.test(d.label))) return null;
  const rest = named.filter((d) => !BLUETOOTH.test(d.label));
  return (rest.find((d) => BUILT_IN.test(d.label)) ?? rest[0])?.deviceId ?? null;
}

export const isBluetoothLabel = (label: string) => BLUETOOTH.test(label);

/** Un toque más corto que esto no es «mantener pulsado»: deja la grabación en marcha sin dedo. */
export const TAP_MS = 450;
/** Menos audio que esto no es una nota de voz. */
export const MIN_MS = 400;

export type ReleaseAction =
  /** Toque corto: sigue grabando sin dedo; se termina tocando ■. */
  | 'lock'
  /** Grabación fijada, el dedo ya se había levantado: este toque la termina. */
  | 'finish'
  | 'cancel'
  /** Mantuvo pulsado pero el micro aún no había arrancado: no hay nada grabado. */
  | 'not-ready'
  /** Grabación fijada: es el dedo del gesto que la fijó al levantarse. */
  | 'ignore';

/** Qué hacer al soltar el botón. `heldMs`: tiempo con el dedo puesto. `started`: el grabador ya está grabando. */
export function onRelease(s: { locked: boolean; fingerUp: boolean; heldMs: number; started: boolean; cancelling: boolean }): ReleaseAction {
  if (s.locked) return s.fingerUp ? 'finish' : 'ignore';
  if (s.cancelling) return 'cancel';
  if (s.heldMs < TAP_MS) return 'lock';
  return s.started ? 'finish' : 'not-ready';
}

/** Mensaje para una nota que volvió sin texto, según lo que midió el servidor. */
export function emptyNoteMessage(r: { reason?: string; narrowband?: boolean }): string {
  if (r.narrowband) return 'El audio ha llegado en calidad de llamada (¿auriculares o manos libres Bluetooth?) y no se entiende. Desconéctalo o acerca el móvil y repite.';
  if (r.reason === 'silence') return 'Apenas se oye nada. Habla más cerca del micrófono y repite.';
  return 'No he entendido la nota. Repítela más despacio o escríbela.';
}
