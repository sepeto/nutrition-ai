'use client';
// Recharts pinta con atributos SVG, que no resuelven variables CSS: aquí se leen los tokens ya resueltos
// y se vuelven a leer cuando el sistema cambia entre claro y oscuro.
import { useEffect, useState } from 'react';

const NAMES = ['surface', 'ink', 'ink2', 'muted', 'grid', 'axis', 'prot', 'carb', 'fat', 'kcal'] as const;
export type Colors = Record<(typeof NAMES)[number], string>;

const FALLBACK: Colors = { surface: '#fcfcfb', ink: '#0b0b0b', ink2: '#52514e', muted: '#898781', grid: '#e1e0d9', axis: '#c3c2b7', prot: '#2a78d6', carb: '#eb6834', fat: '#1baf7a', kcal: '#6250d6' };

function read(): Colors {
  const css = getComputedStyle(document.documentElement);
  return Object.fromEntries(NAMES.map((n) => [n, css.getPropertyValue(`--${n}`).trim() || FALLBACK[n]])) as Colors;
}

export function useColors(): Colors {
  const [colors, setColors] = useState<Colors>(FALLBACK);
  useEffect(() => {
    setColors(read());
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setColors(read());
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return colors;
}
