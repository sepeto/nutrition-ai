'use client';
// El cuerpo con los músculos pintados según su nivel de carga. Es el ÚNICO punto por el que la pestaña Ejercicio y el
// panel «Añadir ejercicio» colocan el cuerpo. Con `viewer` pinta el cuerpo 3D (`Body3D`, three.js cargado en diferido),
// que se puede girar y ampliar, y deja elegir la figura plana 2D (`MuscleMap`); sin `viewer`, o sin WebGL, siempre la 2D.
// Los niveles vienen de la API (`levels` de /api/exercise/day, /week y /preview); el selector Hoy/Semana va fuera.
import { useEffect, useState } from 'react';
import type { MuscleId, MuscleLevels } from '@nutrition/shared';
import { Body3D } from './Body3D';
import { MuscleMap } from './MuscleMap';

export interface BodyFigureProps {
  /** Nivel 0-3 por músculo (los que falten, 0). */
  levels: MuscleLevels;
  selected?: MuscleId | null;
  /** Si se pasa, cada músculo es tocable. `null` = se ha tocado fuera (solo el 3D lo emite). */
  onSelect?: (m: MuscleId | null) => void;
  /** Alto máximo de la figura 2D en px. */
  size?: number;
  /** Visor 3D con ese alto en px. Sin él, figura 2D. */
  viewer?: number;
}

const MODE_KEY = 'ejercicio.cuerpo';

export function BodyFigure({ levels, selected = null, onSelect, size = 300, viewer }: BodyFigureProps) {
  // La preferencia 3D/2D es una comodidad de este navegador; si no se puede leer, 3D.
  const [flat, setFlat] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    try { setFlat(window.localStorage.getItem(MODE_KEY) === '2d'); } catch { /* sin almacenamiento: 3D */ }
  }, []);
  const choose = (next: boolean) => {
    setFlat(next);
    try { window.localStorage.setItem(MODE_KEY, next ? '2d' : '3d'); } catch { /* da igual */ }
  };

  const map = <MuscleMap levels={levels} selected={selected} onSelect={onSelect ? (m) => onSelect(m) : undefined} size={size} />;
  if (!viewer) return map;

  const show3d = !flat && !unavailable;
  return (
    <div>
      {show3d
        ? <Body3D levels={levels} selected={selected} onSelect={(m) => onSelect?.(m)} height={viewer}
            fallback={map} onUnavailable={() => setUnavailable(true)} />
        : map}
      {!unavailable && (
        <div className="mt-2 flex justify-center">
          <div role="group" aria-label="Cómo ver el cuerpo" className="inline-flex rounded-full bg-surface2 p-0.5 text-[12px] font-semibold">
            {([['3D', false], ['Plano', true]] as const).map(([label, value]) => (
              <button key={label} type="button" aria-pressed={flat === value} onClick={() => choose(value)}
                className={`min-h-[32px] rounded-full px-3.5 ${flat === value ? 'bg-surface text-ink shadow-sm' : 'text-muted'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
