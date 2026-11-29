// assetlinks.json del contenedor de Android (TWA): qué se publica según el entorno.
import { describe, expect, it } from 'vitest';
import { assetLinks, parseFingerprints } from '../lib/twaLogic';

const A = Array.from({ length: 32 }, () => 'AB').join(':');
const B = Array.from({ length: 32 }, () => '0f').join(':');

describe('parseFingerprints', () => {
  it('acepta varias huellas separadas por comas y las pasa a mayúsculas', () => {
    expect(parseFingerprints(` ${A} , ${B} `)).toEqual([A, B.toUpperCase()]);
  });
  it('descarta lo que no es una huella SHA-256', () => {
    expect(parseFingerprints(`AB:CD, ${A}, ${A}:AB, sha256`)).toEqual([A]);
    expect(parseFingerprints(undefined)).toEqual([]);
  });
});

describe('assetLinks', () => {
  it('sin configurar no autoriza ninguna app', () => {
    expect(assetLinks(undefined, undefined)).toEqual([]);
    expect(assetLinks('io.sslip.nutrition', '')).toEqual([]);
    expect(assetLinks('', A)).toEqual([]);
  });
  it('un paquete mal escrito tampoco autoriza nada', () => {
    expect(assetLinks('nutrition', A)).toEqual([]);
    expect(assetLinks('com.ejemplo app', A)).toEqual([]);
  });
  it('con paquete y huella declara la app como dueña de todas las direcciones', () => {
    expect(assetLinks(' app.nutrition.twa ', `${A},${B}`)).toEqual([{
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: 'app.nutrition.twa', sha256_cert_fingerprints: [A, B.toUpperCase()] },
    }]);
  });
});
