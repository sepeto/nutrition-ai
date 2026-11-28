import type { MetadataRoute } from 'next';

// Manifiesto PWA: permite «Instalar app» y abrir a pantalla completa (requiere HTTPS fuera de localhost). El resto de la
// PWA (sin conexión y avisos) está en public/sw.js y components/PwaSetup.tsx.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Nutrition AI', short_name: 'Nutrition', start_url: '/', display: 'standalone',
    background_color: '#f9f9f7', theme_color: '#6250d6',
    description: 'Seguimiento de comida y ejercicio con fotos y conversación', lang: 'es', orientation: 'portrait',
    // PNG de 192 y 512 (el segundo también «maskable»): es lo que Android exige para ofrecer «Instalar app».
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
  };
}
