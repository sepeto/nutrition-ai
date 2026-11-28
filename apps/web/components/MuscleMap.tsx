'use client';
// Mapa muscular: figura de frente y de espaldas dibujada en SVG (lienzo de 200 × 400, el boceto aprobado en
// docs/propuesta-salud-integral.html). Músculos principales en el color fuerte del ejercicio (--move), los de apoyo
// más claros (--move2) y el resto neutro. Los colores son tokens de globals.css, así que sirve en claro y oscuro.
// Debajo va la lista en texto de lo trabajado (accesible y, además, tocable).
import type { ReactElement } from 'react';
import { MUSCLE_LABEL, type MuscleId } from '@nutrition/shared';

type Shape =
  | { t: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { t: 'path'; d: string }
  | { t: 'rect'; x: number; y: number; w: number; h: number; r: number };
type Part = { muscle: MuscleId; shape: Shape };

const ell = (cx: number, cy: number, rx: number, ry: number): Shape => ({ t: 'ellipse', cx, cy, rx, ry });
/** El mismo músculo a izquierda y derecha (el lienzo es simétrico respecto a x = 100). */
const pair = (muscle: MuscleId, cx: number, cy: number, rx: number, ry: number): Part[] => [
  { muscle, shape: ell(cx, cy, rx, ry) },
  { muscle, shape: ell(200 - cx, cy, rx, ry) },
];

const FRONT: Part[] = [
  ...pair('hombros', 62, 84, 13, 11),
  { muscle: 'pecho', shape: { t: 'path', d: 'M73,92 h25 v22 q-13,9 -25,0 z' } },
  { muscle: 'pecho', shape: { t: 'path', d: 'M102,92 h25 v22 q-12,9 -25,0 z' } },
  ...pair('biceps', 52, 118, 8, 20),
  ...pair('antebrazos', 44, 178, 7, 23),
  { muscle: 'abdominales', shape: { t: 'rect', x: 87, y: 122, w: 26, h: 54, r: 8 } },
  ...pair('abdominales', 77, 150, 5, 21),
  ...pair('cuadriceps', 83, 238, 14, 41),
  ...pair('gemelos', 81, 326, 8, 29),
];

const BACK: Part[] = [
  { muscle: 'trapecio', shape: { t: 'path', d: 'M80,68 L120,68 L112,104 L100,118 L88,104 Z' } },
  ...pair('hombros', 62, 84, 13, 11),
  { muscle: 'dorsales', shape: { t: 'path', d: 'M70,102 L96,114 L96,158 L77,150 Z' } },
  { muscle: 'dorsales', shape: { t: 'path', d: 'M130,102 L104,114 L104,158 L123,150 Z' } },
  ...pair('triceps', 52, 118, 8, 20),
  ...pair('antebrazos', 44, 178, 7, 23),
  { muscle: 'lumbares', shape: { t: 'rect', x: 90, y: 152, w: 20, h: 24, r: 6 } },
  ...pair('gluteos', 84, 198, 15, 15),
  ...pair('isquios', 83, 252, 13, 32),
  ...pair('gemelos', 81, 324, 9, 27),
];

/** La silueta: cabeza, cuello, tronco, brazos, manos, piernas y pies. */
function Silhouette() {
  const base = { fill: 'var(--body)', stroke: 'var(--body)', strokeWidth: 9, strokeLinejoin: 'round' as const };
  const limbs: [number, number, number, number][] = [
    [52, 116, 10, 32], [148, 116, 10, 32], [44, 180, 8, 30], [156, 180, 8, 30],
    [83, 240, 16, 48], [117, 240, 16, 48], [81, 328, 11, 40], [119, 328, 11, 40], [79, 378, 11, 5], [121, 378, 11, 5],
  ];
  return (
    <g style={base}>
      <circle cx={100} cy={34} r={19} />
      <rect x={93} y={50} width={14} height={16} />
      <path d="M64,74 Q100,62 136,74 L128,182 Q100,194 72,182 Z" />
      {limbs.map(([cx, cy, rx, ry]) => <ellipse key={`${cx}-${cy}`} cx={cx} cy={cy} rx={rx} ry={ry} />)}
      <circle cx={41} cy={220} r={7} />
      <circle cx={159} cy={220} r={7} />
    </g>
  );
}

type Level = 'primary' | 'secondary' | 'none';
const FILL: Record<Level, { fill: string; opacity: number }> = {
  primary: { fill: 'var(--move)', opacity: 1 },
  secondary: { fill: 'var(--move2)', opacity: 1 },
  none: { fill: 'color-mix(in srgb, var(--body) 70%, var(--ink))', opacity: 0.45 },
};

function Figure({ parts, caption, level, selected, onSelect }: {
  parts: Part[]; caption: string; level: (m: MuscleId) => Level; selected?: MuscleId | null; onSelect?: (m: MuscleId) => void;
}) {
  const draw = ({ muscle, shape }: Part, i: number): ReactElement => {
    const isSelected = selected === muscle;
    const common = {
      style: { ...FILL[level(muscle)], cursor: onSelect ? 'pointer' : undefined, transition: 'fill .3s, opacity .3s' },
      stroke: isSelected ? 'var(--ink)' : 'none',
      strokeWidth: isSelected ? 2.5 : 0,
      onClick: onSelect ? () => onSelect(muscle) : undefined,
    };
    if (shape.t === 'ellipse') return <ellipse key={i} {...common} cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} />;
    if (shape.t === 'rect') return <rect key={i} {...common} x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.r} />;
    return <path key={i} {...common} d={shape.d} />;
  };
  return (
    <figure className="m-0 min-w-0 text-center">
      {/* Decorativo para el lector de pantalla: la misma información va en la lista de texto de debajo. */}
      <svg viewBox="0 0 200 400" aria-hidden="true" preserveAspectRatio="xMidYMid meet" className="mx-auto block h-auto max-h-[250px] w-full">
        <Silhouette />
        {parts.map(draw)}
      </svg>
      <figcaption className="text-[11px] uppercase tracking-widest text-muted">{caption}</figcaption>
    </figure>
  );
}

/**
 * `primary` y `secondary` vienen de la API (los de apoyo no repiten los principales). Con `onSelect`, tocar un músculo
 * de la figura o de la lista lo selecciona (lo usa la pestaña Ejercicio para enseñar ejercicios del catálogo).
 */
export function MuscleMap({ primary, secondary, selected, onSelect, compact = false }: {
  primary: readonly MuscleId[]; secondary: readonly MuscleId[]; selected?: MuscleId | null; onSelect?: (m: MuscleId) => void; compact?: boolean;
}) {
  const level = (m: MuscleId): Level => (primary.includes(m) ? 'primary' : secondary.includes(m) ? 'secondary' : 'none');
  const item = (m: MuscleId, kind: Level) => {
    const dot = <i className="mr-1 inline-block h-2 w-2 rounded-full align-middle" style={{ background: FILL[kind].fill }} />;
    return (
      <li key={m}>
        {onSelect
          ? <button type="button" className={`chip ${selected === m ? '!bg-bubble !text-ink' : ''}`} aria-pressed={selected === m} onClick={() => onSelect(m)}>{dot}{MUSCLE_LABEL[m]}</button>
          : <span className="chip">{dot}{MUSCLE_LABEL[m]}</span>}
      </li>
    );
  };
  return (
    <div>
      <div className={`mx-auto grid grid-cols-2 gap-2 ${compact ? 'max-w-[220px]' : 'max-w-[340px]'}`}>
        <Figure parts={FRONT} caption="Frente" level={level} selected={selected} onSelect={onSelect} />
        <Figure parts={BACK} caption="Espalda" level={level} selected={selected} onSelect={onSelect} />
      </div>
      {primary.length + secondary.length === 0 ? (
        <p className="mt-2 text-center text-[12.5px] text-muted">Todavía no hay músculos trabajados este día.</p>
      ) : (
        <div className="mt-2.5 flex flex-col gap-1.5 text-[12.5px]">
          {primary.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted">Principales:</span>
              <ul className="contents">{primary.map((m) => item(m, 'primary'))}</ul>
            </div>
          )}
          {secondary.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted">De apoyo:</span>
              <ul className="contents">{secondary.map((m) => item(m, 'secondary'))}</ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
