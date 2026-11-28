'use client';
// Apertura del micrófono para las notas de voz. Dos cosas que el botón no debe repetir en cada pulsación:
//  1. Elegir el micro del teléfono cuando hay un Bluetooth conectado (si no, graba en calidad de llamada).
//  2. Dejar el micro abierto unos segundos tras una nota: repetir o seguir dictando arranca al instante,
//     en vez de esperar 0,3-1 s a que el sistema lo vuelva a abrir.
import { isBluetoothLabel, pickBuiltInMic } from './micLogic';

/** Lo que se queda abierto el micro después de una nota. Corto: el sistema enseña el indicador mientras tanto. */
const WARM_MS = 20_000;

const AUDIO: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };

let warm: { stream: MediaStream; timer: ReturnType<typeof setTimeout> } | null = null;
/** undefined = aún no se ha mirado · null = vale el micro por defecto · string = micro del teléfono a abrir a propósito. */
let preferred: string | null | undefined;
let listening = false;

const stop = (s: MediaStream) => s.getTracks().forEach((t) => t.stop());
const alive = (s: MediaStream) => s.getAudioTracks().some((t) => t.readyState === 'live' && !t.muted);

function dropWarm() {
  if (!warm) return;
  clearTimeout(warm.timer);
  stop(warm.stream);
  warm = null;
}

function listen() {
  if (listening) return;
  listening = true;
  // Conectar o quitar unos auriculares cambia qué micro conviene.
  navigator.mediaDevices.addEventListener?.('devicechange', () => {
    preferred = undefined;
    dropWarm();
  });
  // En segundo plano no se deja el micro abierto.
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && dropWarm());
}

export interface MicInfo {
  /** Nombre del micro que graba ("Speakerphone", "Bluetooth headset"…). */
  label: string;
  sampleRate?: number;
  /** Se reutilizó el micro que seguía abierto de la nota anterior. */
  reused: boolean;
  /** Había un Bluetooth y se abrió el micro del teléfono a propósito. */
  avoidedBluetooth: boolean;
  /** Pese a todo, graba por Bluetooth (no se encontró otro micro). */
  bluetooth: boolean;
}

/** Abre el micrófono (o reutiliza el que seguía abierto). Lanza lo mismo que getUserMedia. */
export async function acquireMic(): Promise<{ stream: MediaStream; info: MicInfo }> {
  listen();
  let stream: MediaStream | undefined;
  let reused = false;
  if (warm) {
    clearTimeout(warm.timer);
    const s = warm.stream;
    warm = null;
    if (alive(s)) {
      stream = s;
      reused = true;
    } else stop(s);
  }
  let avoidedBluetooth = false;
  if (!stream) {
    if (preferred) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { ...AUDIO, deviceId: { exact: preferred } } });
        avoidedBluetooth = true;
      } catch {
        preferred = undefined; // ese micro ya no está: se vuelve al de por defecto
      }
    }
    stream ??= await navigator.mediaDevices.getUserMedia({ audio: AUDIO });
    // Primera vez (o tras cambiar de dispositivos): con el permiso ya dado se ven los nombres de los micros.
    if (preferred === undefined) {
      try {
        const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
        preferred = pickBuiltInMic(inputs);
        const current = stream.getAudioTracks()[0]?.getSettings().deviceId;
        if (preferred && current !== preferred) {
          const better = await navigator.mediaDevices.getUserMedia({ audio: { ...AUDIO, deviceId: { exact: preferred } } });
          stop(stream);
          stream = better;
          avoidedBluetooth = true;
        }
      } catch {
        preferred = null; // no se pudo elegir: se graba con el que ya está abierto
      }
    }
  }
  const track = stream.getAudioTracks()[0];
  const label = track?.label ?? '';
  return { stream, info: { label, sampleRate: track?.getSettings().sampleRate, reused, avoidedBluetooth, bluetooth: isBluetoothLabel(label) } };
}

/** Devuelve el micro. Con `keepWarm` se queda abierto unos segundos por si se vuelve a pulsar. */
export function releaseMic(stream: MediaStream | undefined, keepWarm: boolean) {
  if (!stream) return;
  if (!keepWarm || !alive(stream) || document.visibilityState === 'hidden') return stop(stream);
  if (warm && warm.stream !== stream) dropWarm();
  if (warm) clearTimeout(warm.timer);
  warm = { stream, timer: setTimeout(dropWarm, WARM_MS) };
}
