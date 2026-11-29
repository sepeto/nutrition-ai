import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Nutrition AI', description: 'Seguimiento nutricional con fotos, conversación y análisis visual',
  // iPhone: icono y nombre al «Añadir a pantalla de inicio» (ahí es donde funcionan los avisos).
  icons: { icon: '/icon.svg', apple: '/icon-192.png' }, appleWebApp: { capable: true, title: 'Nutrition', statusBarStyle: 'default' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', interactiveWidget: 'resizes-content', themeColor: [{ media: '(prefers-color-scheme: dark)', color: '#1a1a19' }, { color: '#fcfcfb' }] };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
