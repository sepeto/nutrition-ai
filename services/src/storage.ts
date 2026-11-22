// Almacén de imágenes detrás de una interfaz. Hoy disco local; en Google Cloud se añade una clase
// GcsImageStorage con los mismos tres métodos y se elige con STORAGE_DRIVER=gcs. Nada más cambia.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface ImageStorage {
  /** Guarda la imagen y devuelve su clave (estable, apta para URL). */
  save(data: Buffer, mediaType: string): Promise<string>;
  read(key: string): Promise<Buffer>;
  /** Ruta absoluta legible por el agente de visión (herramienta Read). En GCS sería una copia temporal. */
  localPath(key: string): Promise<string>;
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
export const isSupportedImage = (mediaType: string) => mediaType in EXT;

export class LocalImageStorage implements ImageStorage {
  constructor(private readonly root: string) {}

  async save(data: Buffer, mediaType: string): Promise<string> {
    const ext = EXT[mediaType];
    if (!ext) throw new Error(`Tipo de imagen no admitido: ${mediaType}`);
    const folder = new Date().toISOString().slice(0, 7);
    await mkdir(path.join(this.root, folder), { recursive: true });
    const key = `${folder}/${randomUUID()}.${ext}`;
    await writeFile(path.join(this.root, key), data);
    return key;
  }

  private resolve(key: string): string {
    const abs = path.resolve(this.root, key);
    if (!abs.startsWith(path.resolve(this.root) + path.sep)) throw new Error('Ruta de imagen no válida');
    return abs;
  }

  read(key: string): Promise<Buffer> {
    return readFile(this.resolve(key));
  }

  async localPath(key: string): Promise<string> {
    return this.resolve(key);
  }
}

/** Fábrica según entorno. `projectRoot` resuelve rutas relativas de UPLOADS_DIR. */
export function createImageStorage(projectRoot: string, env: NodeJS.ProcessEnv = process.env): ImageStorage {
  const driver = env.STORAGE_DRIVER ?? 'local';
  if (driver !== 'local') throw new Error(`STORAGE_DRIVER=${driver} aún no implementado (solo "local")`);
  return new LocalImageStorage(path.resolve(projectRoot, env.UPLOADS_DIR ?? './data/uploads'));
}
