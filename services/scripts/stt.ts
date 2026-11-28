// Prueba de la transcripción de voz desde consola, con el mismo código que usa la API. Sirve para medir en el servidor.
//   npm run stt -- nota.webm [otra.m4a ...]
// En el servidor: `dc exec app npm run stt -- /ruta/en/el/contenedor.webm`.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSpeechToText } from '../src/speech';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const files = process.argv.slice(2);
if (!files.length) {
  console.log('Uso: npm run stt -- <audio> [audio...]');
  process.exit(1);
}

const stt = createSpeechToText(root, { ...process.env, STT_DRIVER: process.env.STT_DRIVER ?? 'sherpa' });
let t = Date.now();
// El total del primer fichero incluye cargar el modelo (unos segundos, solo una vez por arranque).
for (const f of files) {
  const res = await stt.transcribe(await readFile(f), '');
  const total = Date.now() - t;
  console.log(`\n${path.basename(f)} · ${res.audioSeconds.toFixed(1)} s de audio · decodificar ${res.ms} ms (x${(res.audioSeconds / (res.ms / 1000)).toFixed(1)} tiempo real) · total ${total} ms`);
  console.log(`  volumen ${res.rmsDb} dB (pico ${res.peakDb}) · caída entre bandas ${res.bandDropDb} dB${res.narrowband ? ' → calidad de llamada' : ''}${res.reason ? ` · vacío por: ${res.reason}` : ''}${res.rejectedText ? ` · descartado: «${res.rejectedText}»` : ''}`);
  console.log(`  «${res.text}»`);
  t = Date.now();
}
