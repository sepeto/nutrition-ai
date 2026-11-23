// Voz a texto detrás de una interfaz, como las fotos. Hoy: Parakeet TDT 0.6B v3 (int8) con sherpa-onnx, en la CPU
// del propio servidor, sin red ni API de pago. Se elige con STT_DRIVER (sherpa | mock | off).
// El navegador graba en el formato que pueda (webm/opus en Android, mp4/aac en iPhone): ffmpeg lo pasa a 16 kHz mono.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

export interface Transcription {
  text: string;
  /** Duración del audio en segundos. */
  audioSeconds: number;
  /** Milisegundos que tardó en transcribir (sin contar la conversión de formato). */
  ms: number;
}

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

  constructor(private readonly modelDir: string, private readonly threads: number) {}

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

  transcribe(audio: Buffer, _mediaType: string): Promise<Transcription> {
    const run = async () => {
      const samples = await decodeToPcm(audio);
      const audioSeconds = samples.length / SAMPLE_RATE;
      if (audioSeconds < 0.3) return { text: '', audioSeconds, ms: 0 };
      const recognizer = await this.load();
      const started = Date.now();
      const stream = recognizer.createStream();
      stream.acceptWaveform({ samples, sampleRate: SAMPLE_RATE });
      const result = await recognizer.decodeAsync(stream);
      return { text: result.text.trim(), audioSeconds, ms: Date.now() - started };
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

export const DEFAULT_STT_MODEL_DIR = './data/models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8';

/**
 * Fábrica según entorno. Sin STT_DRIVER: sherpa si el modelo está descargado, si no, apagado
 * (la web oculta el micrófono). `projectRoot` resuelve rutas relativas de STT_MODEL_DIR.
 */
export function createSpeechToText(projectRoot: string, env: NodeJS.ProcessEnv = process.env): SpeechToText {
  const modelDir = path.resolve(projectRoot, env.STT_MODEL_DIR ?? DEFAULT_STT_MODEL_DIR);
  const hasModel = existsSync(path.join(modelDir, 'tokens.txt'));
  const driver = env.STT_DRIVER ?? (hasModel ? 'sherpa' : 'off');
  if (driver === 'off') return disabled;
  if (driver === 'mock') return mockSpeechToText;
  if (driver !== 'sherpa') throw new Error(`STT_DRIVER=${driver} no existe (sherpa | mock | off)`);
  if (!hasModel) throw new Error(`STT_DRIVER=sherpa pero no está el modelo en ${modelDir} (npm run stt:modelo)`);
  const threads = Number(env.STT_THREADS ?? Math.max(1, Math.min(4, os.availableParallelism() - 1)));
  const stt = new SherpaSpeechToText(modelDir, threads);
  void stt.warmUp().catch(() => undefined);
  return stt;
}
