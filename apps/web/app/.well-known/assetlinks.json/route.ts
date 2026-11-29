// Enlace entre este dominio y la app de Android (TWA). Lo lee Android, sin sesión: `proxy.ts` lo deja pasar.
// El paquete y las huellas vienen del entorno (TWA_PACKAGE_NAME, TWA_SHA256_FINGERPRINTS); sin ellos responde `[]`.
import { assetLinks } from '../../../lib/twaLogic';

// Se lee el entorno en cada petición: la imagen se construye sin esas variables.
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(assetLinks(process.env.TWA_PACKAGE_NAME, process.env.TWA_SHA256_FINGERPRINTS), {
    headers: { 'Cache-Control': 'public, max-age=300' },
  });
}
