// Voz a texto detrás de una interfaz, como las fotos. Hoy: Parakeet TDT 0.6B v3 (int8) con sherpa-onnx, en la CPU
// del propio servidor, sin red ni API de pago. Se elige con STT_DRIVER (sherpa | mock | off).
// El navegador graba en el formato que pueda (webm/opus en Android, mp4/aac en iPhone): ffmpeg lo pasa a 16 kHz mono.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

export interface Transcription {
  text: string;
  /** Duración del audio en segundos. */
  audioSeconds: number;
  /** Milisegundos que tardó en transcribir (sin contar la conversión de formato). */
  ms: number;
  /** Volumen del audio en dBFS (0 = máximo). Pico por debajo de -40 ≈ micrófono mudo o silencio. */
  peakDb?: number;
  rmsDb?: number;
  /** Si el resultado salió vacío, nombre del audio guardado para escucharlo en Monitor (se borra a los 7 días). */
  debugFile?: string;
  /** Por qué `text` va vacío: no había voz, el modelo no sacó nada o lo que sacó no era fiable. */
  reason?: EmptyReason;
  /** El audio llegó en calidad de llamada (cortado a 4 kHz): casi siempre un manos libres o auricular Bluetooth. */
  narrowband?: boolean;
  /** Caída en dB entre la banda de 2-3,4 kHz y la de 4,5-7 kHz (ver `bandDropDb`). */
  bandDropDb?: number;
  /** Lo que dijo el modelo cuando se descartó por no fiable (solo para el log). */
  rejectedText?: string;
}

/** silence = casi mudo, ni se intenta · unintelligible = hay sonido pero no salen palabras fiables. */
export type EmptyReason = 'silence' | 'unintelligible';

export interface SpeechToText {
  readonly enabled: boolean;
  transcribe(audio: Buffer, mediaType: string): Promise<Transcription>;
}

/** Notas de voz: tope para que nadie bloquee el servidor con un audio de media hora. */
export const MAX_AUDIO_SECONDS = 120;
export const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const SAMPLE_RATE = 16000;

const AUDIO_TYPES = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/aac', 'video/mp4', 'video/webm'];
/** El navegador manda cosas como "audio/webm;codecs=opus": se compara solo el tipo base. */
export const isSupportedAudio = (mediaType: string) => AUDIO_TYPES.includes(mediaType.split(';')[0]!.trim().toLowerCase());

export class SpeechError extends Error {
  readonly statusCode = 400;
  /** Audio guardado para depurar (ver `debugFile` en Transcription). */
  debugFile?: string;
}

/** Pico y RMS en dBFS: distingue "el micrófono grabó silencio" de "el modelo no entendió". */
export function audioLevel(samples: Float32Array): { peakDb: number; rmsDb: number } {
  let peak = 0;
  let sum = 0;
  for (const s of samples) {
    const a = Math.abs(s);
    if (a > peak) peak = a;
    sum += s * s;
  }
  const db = (x: number) => Math.round((x > 0 ? 20 * Math.log10(x) : -120) * 10) / 10;
  return { peakDb: db(peak), rmsDb: db(Math.sqrt(sum / Math.max(1, samples.length))) };
}

/** Por debajo de esto no hay voz que transcribir: el modelo, con silencio, se inventa palabras sueltas. */
export const SILENCE_RMS_DB = -38;
export const SILENCE_PEAK_DB = -30;
export const isSilence = (l: { peakDb: number; rmsDb: number }) => l.rmsDb < SILENCE_RMS_DB || l.peakDb < SILENCE_PEAK_DB;

/** FFT radix-2 en el sitio (tamaño potencia de 2). Solo se usa para medir bandas, no hace falta más. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b]! * wr - im[b]! * wi;
        const xi = re[b]! * wi + im[b]! * wr;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
      }
    }
  }
}

/** A partir de esta caída entre bandas el audio es de banda estrecha (calidad de llamada telefónica). */
export const NARROWBAND_DROP_DB = 40;

/**
 * Cuánto cae la energía (dB) de la banda 2-3,4 kHz a la de 4,5-7 kHz, midiendo solo los tramos con voz.
 * La voz normal cae poco; un audio que pasó por un manos libres Bluetooth (8 kHz) no tiene nada por encima de 4 kHz.
 */
export function bandDropDb(samples: Float32Array, sampleRate = SAMPLE_RATE): number {
  const N = 512;
  const bin = (hz: number) => Math.round((hz * N) / sampleRate);
  const [lo0, lo1, hi0, hi1] = [bin(2000), bin(3400), bin(4500), bin(7000)];
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const frames: { e: number; lo: number; hi: number }[] = [];
  for (let off = 0; off + N <= samples.length; off += N) {
    let e = 0;
    for (let i = 0; i < N; i++) {
      const v = samples[off + i]!;
      e += v * v;
      re[i] = v * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
      im[i] = 0;
    }
    fft(re, im);
    let lo = 0;
    let hi = 0;
    for (let k = lo0; k < lo1; k++) lo += re[k]! * re[k]! + im[k]! * im[k]!;
    for (let k = hi0; k < hi1; k++) hi += re[k]! * re[k]! + im[k]! * im[k]!;
    frames.push({ e, lo: lo / (lo1 - lo0), hi: hi / (hi1 - hi0) });
  }
  if (!frames.length) return 0;
  const maxE = frames.reduce((m, f) => Math.max(m, f.e), 0);
  const voiced = frames.filter((f) => f.e > maxE / 100); // a menos de 20 dB del tramo más fuerte
  const lo = voiced.reduce((s, f) => s + f.lo, 0);
  const hi = voiced.reduce((s, f) => s + f.hi, 0);
  if (lo <= 0) return 0;
  return Math.round(10 * Math.log10(lo / Math.max(hi, 1e-20)) * 10) / 10;
}

// Parakeet v3 detecta el idioma solo y no se le puede fijar: con audio malo deriva al inglés o suelta muletillas.
// La app se usa en español, así que eso se descarta en vez de ponerlo en la caja como si fuera lo dictado.
const FILLERS = new Set(['yeah', 'yes', 'yep', 'um', 'uh', 'mm', 'mmm', 'hmm', 'hm', 'mhm', 'oh', 'ah', 'eh', 'huh', 'bye', 'thanks', 'thank', 'you']);
const ENGLISH = new Set(['the', 'i', 'you', 'is', 'are', 'and', 'of', 'to', 'it', 'that', 'this', 'not', 'just', 'should', 'what', 'have', 'was', 'for', 'with', 'my', 'we', 'do', 'be', 'but', 'they', 'she', 'there', 'will', 'would', 'can', "don't", "i'm", "it's", 'so', 'on', 'at']);
const SPANISH = new Set(['de', 'la', 'el', 'que', 'y', 'en', 'un', 'una', 'con', 'he', 'me', 'los', 'las', 'por', 'para', 'del', 'al', 'es', 'mi', 'lo', 'se', 'más', 'mas', 'medio', 'gramos', 'hoy', 'ayer', 'como', 'poco', 'dos', 'tres', 'uno', 'también', 'pero', 'sin', 'muy', 'ya', 'le', 'su', 'te', 'comido', 'tomado', 'bebido', 'desayuno', 'cena', 'comida', 'no', 'sí', 'si', 'a', 'o']);

/** ¿Lo que devolvió el modelo es ruido (muletillas sueltas o frases en inglés) y no un dictado en español? */
export function isUnreliableText(text: string): boolean {
  const words = text.toLowerCase().replace(/[^\p{L}' -]/gu, ' ').split(/[\s-]+/).filter(Boolean);
  if (!words.length) return true;
  if (words.length <= 3 && words.every((w) => FILLERS.has(w))) return true;
  const en = words.filter((w) => ENGLISH.has(w)).length;
  const es = words.filter((w) => SPANISH.has(w)).length;
  return en >= 2 && en > es;
}

const DEBUG_DAYS = 7;
const EXT: Record<string, string> = { 'audio/webm': 'webm', 'video/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'video/mp4': 'm4a', 'audio/aac': 'aac', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav' };
export const DEBUG_FILE_RE = /^\d{8}-\d{6}-[0-9a-f]{8}\.(webm|ogg|m4a|aac|mp3|wav|bin)$/;

/** Guarda una nota de voz problemática y borra las de más de 7 días. Nunca lanza: depurar no debe romper nada. */
async function keepForDebug(dir: string | undefined, audio: Buffer, mediaType: string): Promise<string | undefined> {
  if (!dir) return undefined;
  try {
    await mkdir(dir, { recursive: true });
    const now = new Date();
    for (const f of await readdir(dir)) {
      const st = await stat(path.join(dir, f)).catch(() => null);
      if (st && now.getTime() - st.mtimeMs > DEBUG_DAYS * 864e5) await rm(path.join(dir, f), { force: true });
    }
    const stamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    const name = `${stamp}-${randomUUID().slice(0, 8)}.${EXT[mediaType.split(';')[0]!.trim().toLowerCase()] ?? 'bin'}`;
    await writeFile(path.join(dir, name), audio);
    return name;
  } catch {
    return undefined;
  }
}

/** Convierte cualquier audio a PCM float32 mono a 16 kHz. Por fichero temporal: el mp4 de iPhone no se lee bien desde un pipe. */
export async function decodeToPcm(audio: Buffer, ffmpeg = process.env.FFMPEG_PATH ?? 'ffmpeg'): Promise<Float32Array> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'stt-'));
  const input = path.join(dir, 'in');
  try {
    await writeFile(input, audio);
    const pcm = await new Promise<Buffer>((resolve, reject) => {
      const p = spawn(ffmpeg, ['-nostdin', '-v', 'error', '-i', input, '-t', String(MAX_AUDIO_SECONDS), '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 'f32le', 'pipe:1']);
      const out: Buffer[] = [];
      let err = '';
      p.stdout.on('data', (d: Buffer) => out.push(d));
      p.stderr.on('data', (d: Buffer) => (err += d.toString()));
      p.on('error', (e) => reject(new Error(`No se pudo lanzar ffmpeg: ${e.message}`)));
      p.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new SpeechError(`Audio no legible: ${err.trim().slice(0, 200) || `ffmpeg salió con ${code}`}`))));
    });
    // Copia alineada: el Buffer de Node puede no empezar en múltiplo de 4.
    const samples = new Float32Array(pcm.byteLength / 4);
    new Uint8Array(samples.buffer).set(pcm.subarray(0, samples.byteLength));
    return samples;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Tipos mínimos de sherpa-onnx-node (paquete CommonJS sin .d.ts).
type Recognizer = {
  createStream(): { acceptWaveform(w: { samples: Float32Array; sampleRate: number }): void };
  decodeAsync(stream: unknown): Promise<{ text: string }>;
};

class SherpaSpeechToText implements SpeechToText {
  readonly enabled = true;
  private recognizer?: Promise<Recognizer>;
  /** Una transcripción cada vez: cada una ya usa todos los hilos que se le dan. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly modelDir: string, private readonly threads: number, readonly debugDir?: string) {}

  private load(): Promise<Recognizer> {
    this.recognizer ??= (async () => {
      const require = createRequire(import.meta.url);
      const sherpa = require('sherpa-onnx-node') as { OfflineRecognizer: { createAsync(c: unknown): Promise<Recognizer> } };
      const f = (name: string) => path.join(this.modelDir, name);
      return sherpa.OfflineRecognizer.createAsync({
        featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
        modelConfig: {
          transducer: { encoder: f('encoder.int8.onnx'), decoder: f('decoder.int8.onnx'), joiner: f('joiner.int8.onnx') },
          tokens: f('tokens.txt'),
          modelType: 'nemo_transducer',
          numThreads: this.threads,
          provider: 'cpu',
          debug: 0,
        },
        decodingMethod: 'greedy_search',
      });
    })();
    this.recognizer.catch(() => (this.recognizer = undefined)); // si falla la carga, se reintenta en la siguiente
    return this.recognizer;
  }

  /** Carga el modelo antes de la primera nota de voz (tarda unos segundos). */
  warmUp(): Promise<unknown> {
    return this.load();
  }

  transcribe(audio: Buffer, mediaType: string): Promise<Transcription> {
    const run = async (): Promise<Transcription> => {
      let samples: Float32Array;
      try {
        samples = await decodeToPcm(audio);
      } catch (e) {
        if (e instanceof SpeechError) e.debugFile = await keepForDebug(this.debugDir, audio, mediaType);
        throw e;
      }
      const audioSeconds = samples.length / SAMPLE_RATE;
      const level = audioLevel(samples);
      let text = '';
      let ms = 0;
      let reason: EmptyReason | undefined;
      let rejectedText: string | undefined;
      const drop = bandDropDb(samples);
      const narrowband = drop >= NARROWBAND_DROP_DB;
      // Sin voz no se pregunta al modelo: con silencio se inventa palabras sueltas.
      if (audioSeconds < 0.3 || isSilence(level)) reason = 'silence';
      else {
        const recognizer = await this.load();
        const started = Date.now();
        const stream = recognizer.createStream();
        stream.acceptWaveform({ samples, sampleRate: SAMPLE_RATE });
        text = (await recognizer.decodeAsync(stream)).text.trim();
        ms = Date.now() - started;
        if (!text) reason = 'unintelligible';
        else if (isUnreliableText(text)) {
          rejectedText = text;
          text = '';
          reason = 'unintelligible';
        }
      }
      const debugFile = text ? undefined : await keepForDebug(this.debugDir, audio, mediaType);
      return { text, audioSeconds, ms, ...level, debugFile, reason, narrowband, bandDropDb: drop, rejectedText };
    };
    const job = this.queue.then(run, run);
    this.queue = job.catch(() => undefined);
    return job;
  }
}

const disabled: SpeechToText = {
  enabled: false,
  transcribe: () => Promise.reject(new SpeechError('La transcripción de voz no está activada en este servidor')),
};

/** Para tests: no carga modelo ni llama a ffmpeg. */
export const mockSpeechToText: SpeechToText = {
  enabled: true,
  transcribe: async (audio) => ({ text: 'he comido un plátano', audioSeconds: audio.length / 32000, ms: 1 }),
};

/** Carpeta de notas de voz problemáticas (junto a las fotos, que ya es un volumen persistente en producción). */
export const voiceDebugDir = (projectRoot: string, env: NodeJS.ProcessEnv = process.env) =>
  path.resolve(projectRoot, env.UPLOADS_DIR ?? './data/uploads', '_voz');

export const DEFAULT_STT_MODEL_DIR = './data/models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8';

/**
 * Fábrica según entorno. Sin STT_DRIVER: sherpa si el modelo está descargado, si no, apagado
 * (la web oculta el micrófono). `projectRoot` resuelve rutas relativas de STT_MODEL_DIR.
 */
export function createSpeechToText(projectRoot: string, env: NodeJS.ProcessEnv = process.env): SpeechToText & { debugDir?: string } {
  const modelDir = path.resolve(projectRoot, env.STT_MODEL_DIR ?? DEFAULT_STT_MODEL_DIR);
  const hasModel = existsSync(path.join(modelDir, 'tokens.txt'));
  const driver = env.STT_DRIVER ?? (hasModel ? 'sherpa' : 'off');
  if (driver === 'off') return disabled;
  if (driver === 'mock') return mockSpeechToText;
  if (driver !== 'sherpa') throw new Error(`STT_DRIVER=${driver} no existe (sherpa | mock | off)`);
  if (!hasModel) throw new Error(`STT_DRIVER=sherpa pero no está el modelo en ${modelDir} (npm run stt:modelo)`);
  const threads = Number(env.STT_THREADS ?? Math.max(1, Math.min(4, os.availableParallelism() - 1)));
  const stt = new SherpaSpeechToText(modelDir, threads, voiceDebugDir(projectRoot, env));
  void stt.warmUp().catch(() => undefined);
  return stt;
}
