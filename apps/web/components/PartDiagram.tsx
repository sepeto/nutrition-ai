'use client';
// Dibujo ampliado de un músculo con sus partes (pecho, hombros, glúteos, cuello): cada parte se pinta con un nivel 0-3
// (carga de la semana o cuánto la trabaja un ejercicio, lo decide quien lo usa) y, si se pasa `onPart`, se puede tocar.
// La elegida se eleva y brilla con su propio color; las demás se apagan sin perder el suyo. Lo usan el zoom del cuerpo
// y la ficha del ejercicio.
import { useId } from 'react';
import { MUSCLE_PART_LABEL, type MuscleId, type MusclePartId } from '@nutrition/shared';
import { PART_SHAPES, PART_VIEW } from '@/lib/partShapes';

const FILL = ['var(--m0)', 'var(--m1)', 'var(--m2)', 'var(--m3)'] as const;

export const hasPartDiagram = (muscle: MuscleId) => Boolean(PART_SHAPES[muscle]);

export function PartDiagram({ muscle, levelOf, part = null, onPart, caption, short = false, className = '' }: {
  muscle: MuscleId; levelOf: (p: MusclePartId) => number; part?: MusclePartId | null;
  onPart?: (p: MusclePartId | null) => void; caption?: (p: MusclePartId) => string | undefined;
  /** En pequeño: cada parte lleva solo su cifra (el nombre lo pone la leyenda de quien lo usa). */
  short?: boolean; className?: string;
}) {
  const id = useId().replace(/:/g, '');
  const view = PART_SHAPES[muscle];
  if (!view) return null;
  const level = (p: MusclePartId) => Math.max(0, Math.min(3, levelOf(p)));
  // La parte elegida se pinta la última para que su sombra quede por encima de las demás.
  const drawn = [...view.shapes].sort((a, b) => Number(a.part === part) - Number(b.part === part));
  return (
    <svg viewBox={`0 0 ${PART_VIEW.width} ${PART_VIEW.height}`} className={`part-draw block h-auto w-full overflow-visible ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}l`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.5" /><stop offset="0.45" stopColor="#fff" stopOpacity="0.06" /><stop offset="1" stopColor="#000" stopOpacity="0.14" /></linearGradient>
        <linearGradient id={`${id}o`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.75" /><stop offset="0.35" stopColor="#fff" stopOpacity="0.12" /><stop offset="1" stopColor="#000" stopOpacity="0.22" /></linearGradient>
        <radialGradient id={`${id}s`} cx="0.3" cy="0.1" r="0.7"><stop offset="0" stopColor="#fff" stopOpacity="0.35" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
      {view.extras?.map((x) => x.d && <path key={x.d} d={x.d} fill="var(--body)" />)}
      {drawn.map((s) => (
        // El brillo de la elegida es del color de su carga: una parte sin trabajar no brilla en rojo.
        <g key={s.d} className={`${onPart ? 'part' : 'part-still'} ${part === s.part ? 'part-on' : part ? 'part-dim' : ''}`}
          style={{ ['--glow' as string]: level(s.part) === 0 ? 'var(--axis)' : FILL[level(s.part)] }}
          onClick={onPart ? () => onPart(part === s.part ? null : s.part) : undefined}>
          <path d={s.d} fill={FILL[level(s.part)]} stroke={part === s.part ? '#fff' : 'var(--axis)'} strokeWidth={part === s.part ? 1.6 : 1}
            strokeDasharray={part !== s.part && level(s.part) === 0 ? '3 2' : undefined} strokeLinejoin="round" />
          <path d={s.d} fill={`url(#${id}${part === s.part ? 'o' : 'l'})`} pointerEvents="none" />
          <path d={s.d} fill={`url(#${id}s)`} pointerEvents="none" />
        </g>
      ))}
      {view.shapes.map((s) => s.label && (
        <text key={`t${s.d}`} x={s.label[0]} y={s.label[1]} textAnchor="middle" fontSize={short ? 11 : part === s.part ? 10 : 9} fontWeight="700" fill="var(--ink)" pointerEvents="none" opacity={part && part !== s.part ? 0.75 : 1}
          style={{ paintOrder: 'stroke', stroke: 'color-mix(in srgb, var(--surface) 82%, transparent)', strokeWidth: 1.8, strokeLinejoin: 'round' }}>
          {short ? caption?.(s.part) ?? MUSCLE_PART_LABEL[s.part] : <>{MUSCLE_PART_LABEL[s.part]}{caption?.(s.part) ? <tspan fontWeight="600" fontSize="8"> {caption(s.part)}</tspan> : null}</>}
        </text>
      ))}
      {view.extras?.map((x) => x.text && x.at && <text key={x.text} x={x.at[0]} y={x.at[1]} textAnchor="middle" fontSize="9" fontWeight="600" fill="var(--ink2)">{x.text}</text>)}
    </svg>
  );
}
