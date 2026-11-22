import type { NextConfig } from 'next';

const config: NextConfig = {
  // @nutrition/shared se distribuye como TypeScript: Next lo compila.
  transpilePackages: ['@nutrition/shared'],
  // Sin gzip: la compresión retiene los eventos SSE del chat en vez de enviarlos al momento.
  compress: false,
  devIndicators: false,
  // En desarrollo Next solo sirve sus recursos a localhost; esto permite abrir la app desde el móvil por la IP de casa.
  // *.trycloudflare.com: túnel temporal para probar fuera de casa (ver docs/ACCESO_EXTERNO.md).
  allowedDevOrigins: ['192.168.*.*', '10.*.*.*', '*.trycloudflare.com'],
};

export default config;
