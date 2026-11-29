// App de Android como contenedor de la PWA (TWA): lo puro. Android solo abre la web a pantalla completa, sin barra de
// direcciones, si el dominio declara en /.well-known/assetlinks.json qué app (paquete + huella de su clave de firma) es suya.

/** Huella SHA-256 de un certificado tal como la da `keytool`: 32 pares hexadecimales separados por dos puntos. */
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
/** Nombre de paquete de Android: al menos dos segmentos (`com.ejemplo.app`). */
const PACKAGE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/i;

/** Huellas separadas por comas (la de la clave propia y, si se publica, la de Google Play). Las mal escritas se descartan. */
export function parseFingerprints(raw: string | undefined): string[] {
  return (raw ?? '').split(',').map((f) => f.trim().toUpperCase()).filter((f) => FINGERPRINT.test(f));
}

/**
 * Contenido de assetlinks.json. Sin paquete o sin huellas válidas devuelve la lista vacía: la web sigue igual y
 * ninguna app queda autorizada (un TWA sin autorizar se abre como pestaña con barra, no se rompe).
 */
export function assetLinks(packageName: string | undefined, rawFingerprints: string | undefined) {
  const name = (packageName ?? '').trim();
  const fingerprints = parseFingerprints(rawFingerprints);
  if (!PACKAGE.test(name) || !fingerprints.length) return [];
  return [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: name, sha256_cert_fingerprints: fingerprints },
  }];
}
