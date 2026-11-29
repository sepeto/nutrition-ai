'use client';
// El cuerpo con los músculos pintados según su nivel de carga. Es el ÚNICO punto por el que la pestaña Ejercicio y el
// panel «Añadir ejercicio» colocan el cuerpo. Con `viewer` pinta el cuerpo 3D (`Body3D`, three.js cargado en diferido),
// que se puede girar y ampliar, y deja elegir la figura plana 2D (`MuscleMap`); sin `viewer`, o sin WebGL, siempre la 2D.
// Los niveles vienen de la API (`levels` de /api/exercise/day, /week y /preview). Debajo va UNA sola leyenda: el visor
// 3D trae la suya dentro, así que la de aquí solo se pinta con la figura plana; el «?» explica qué significa cada nivel.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { MuscleId, MuscleLevels, MusclePartId } from '@nutrition/shared';
import { levelHelp } from '@/lib/exerciseLogic';
import { Body3D, type Body3DPart } from './Body3D';
import { MuscleLegend, MuscleMap } from './MuscleMap';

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
  /** Visor 3D compacto (≈ 240 px, sin leyenda ni conmutador), para que el panel de añadir refleje el cuerpo mientras se ajusta. */
  compact?: boolean;
  /** De qué periodo son los niveles: decide el texto de la explicación de la leyenda. */
  scope?: 'day' | 'week';
  /** Con `scope: 'week'`: a cuántas semanas equivale el periodo y cómo se dice, para explicar los niveles. */
  period?: { weeks: number; when: string };
  /** Partes del músculo seleccionado: el 3D las pinta sobre el propio modelo, con etiquetas tocables. */
  parts?: Body3DPart[] | null;
  part?: MusclePartId | null;
  onPart?: (part: MusclePartId | null) => void;
  /** Lo que se pone encima de la figura plana para ver las partes (el 3D no lo necesita: las pinta él). */
  flatZoom?: ReactNode;
}

const MODE_KEY = 'ejercicio.cuerpo';

export function BodyFigure({ levels, selected = null, onSelect, size = 300, viewer, compact = false, scope = 'day', period, parts, part, onPart, flatZoom }: BodyFigureProps) {
  // La preferencia 3D/2D es una comodidad de este navegador; si no se puede leer, 3D.
  const [flat, setFlat] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  // Cada reintento monta el visor de nuevo (otra clave): un fallo pasajero (memoria, contexto perdido) no deja sin 3D.
  const [attempt, setAttempt] = useState(0);
  const [help, setHelp] = useState(false);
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
        ? <Body3D key={attempt} levels={levels} selected={selected} onSelect={(m) => onSelect?.(m)} height={viewer} compact={compact} parts={parts} part={part} onPart={onPart}
            // Mientras llega el modelo se ve ya la figura plana con sus niveles, no un hueco vacío.
            placeholder={map} fallback={map} onUnavailable={() => setUnavailable(true)} />
        : <div className="relative">{map}{flatZoom}</div>}
      {/* En compacto (panel de añadir) no hay controles: se respeta la preferencia guardada y la leyenda la pone quien lo usa. */}
      {!compact && (<>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        {!unavailable ? (
          <div role="group" aria-label="Cómo ver el cuerpo" className="seg-lg">
            {([['3D', false], ['Plano', true]] as const).map(([label, value]) => (
              <button key={label} type="button" aria-pressed={flat === value} onClick={() => choose(value)}>{label}</button>
            ))}
          </div>
        ) : (
          <button type="button" className="press min-h-11 rounded-xl px-3 text-[13.5px] font-semibold text-accent"
            onClick={() => { setAttempt((n) => n + 1); setUnavailable(false); }}>
            No se ha podido cargar el 3D · Reintentar
          </button>
        )}
        <div className="flex items-center gap-1">
          {!show3d && <MuscleLegend />}
          <button type="button" className="grid h-11 w-11 flex-none place-items-center" aria-expanded={help} aria-label="Qué significan Ligero, Medio e Intenso" onClick={() => setHelp(!help)}>
            <span className="grid h-7 w-7 place-items-center rounded-full border border-line bg-surface2 text-[13px] font-bold text-ink2" aria-hidden>?</span>
          </button>
        </div>
      </div>
      {help && <p className="mt-1 rounded-xl bg-surface2 px-3 py-2 text-[12.5px] text-ink2" role="note">{levelHelp(scope, period)}</p>}
      </>)}
    </div>
  );
}
