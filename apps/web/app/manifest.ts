import type { MetadataRoute } from 'next';

// Manifiesto PWA: permite "Añadir a pantalla de inicio" y abrir a pantalla completa (requiere HTTPS fuera de localhost).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Nutrition AI', short_name: 'Nutrition', start_url: '/', display: 'standalone',
    background_color: '#f9f9f7', theme_color: '#6250d6',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
