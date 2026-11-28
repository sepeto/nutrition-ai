'use client';
// Mapa muscular: figura anatómica de frente y de espaldas en SVG (trazados propios, en lib/muscleShapes.ts). Cada
// músculo se pinta según su NIVEL de carga (0 sin trabajar · 1 ligero · 2 medio · 3 intenso), que viene de la API; aquí no
// se calcula nada. Los colores son tokens de globals.css (--m0…--m3), así que sirve en claro y oscuro. Con `onSelect`
// cada músculo es tocable (con un margen invisible alrededor). `MuscleMini` es la versión pequeña para las listas.
import { MUSCLE_LABEL, MUSCLES, type MuscleId, type MuscleLevel, type MuscleLevels } from '@nutrition/shared';
import { LEVEL_LABEL } from '@/lib/exerciseLogic';
import { BACK, FRONT, HALF_BODY, HEAD, MAP_HEIGHT, MAP_WIDTH, MIRROR, type MusclePart } from '@/lib/muscleShapes';

const FILL = ['var(--m0)', 'var(--m1)', 'var(--m2)', 'var(--m3)'] as const;
const SIDES = ['', MIRROR];

function Body() {
  return (
    <g fill="var(--body)">
      {SIDES.map((t) => <g key={t} transform={t || undefined}>{HALF_BODY.map((d) => <path key={d} d={d} />)}</g>)}
      <ellipse cx={HEAD.cx} cy={HEAD.cy} rx={HEAD.rx} ry={HEAD.ry} />
    </g>
  );
}

function Muscles({ parts, levels, selected, onSelect }: { parts: MusclePart[]; levels: MuscleLevels; selected?: MuscleId | null; onSelect?: (m: MuscleId) => void }) {
  return (
    <>
      {SIDES.map((t) => (
        <g key={t} transform={t || undefined}>
          {parts.map((p) => (
            <path key={p.d} d={p.d} className={onSelect ? 'muscle' : undefined} fill={FILL[levels[p.muscle] ?? 0]}
              // El trazo transparente agranda la zona tocable sin cambiar el dibujo.
              stroke={selected === p.muscle ? 'var(--ink)' : 'transparent'} strokeWidth={selected === p.muscle ? 2 : onSelect ? 9 : 0}
              strokeLinejoin="round" pointerEvents={onSelect ? 'all' : 'none'} onClick={onSelect ? () => onSelect(p.muscle) : undefined} />
          ))}
        </g>
      ))}
    </>
  );
}

/** Frases del estilo «Pecho: intenso» para el lector de pantalla (la figura es decorativa). */
function summary(levels: MuscleLevels): string {
  const worked = MUSCLES.filter((m) => (levels[m] ?? 0) > 0);
  return worked.length ? worked.map((m) => `${MUSCLE_LABEL[m]}: ${LEVEL_LABEL[levels[m] ?? 0].toLowerCase()}`).join('. ') : 'Ningún músculo trabajado';
}

/**
 * `levels`: nivel de cada músculo (los que falten, 0). `size` limita el alto de cada figura en px; el dibujo conserva
 * siempre su proporción (no se deforma en pantallas anchas).
 */
export function MuscleMap({ levels, selected, onSelect, size = 300 }: {
  levels: MuscleLevels; selected?: MuscleId | null; onSelect?: (m: MuscleId) => void; size?: number;
}) {
  const figure = (parts: MusclePart[], caption: string) => (
    <figure className="m-0 min-w-0 flex-1 text-center" style={{ maxWidth: (size * MAP_WIDTH) / MAP_HEIGHT }}>
      <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} aria-hidden="true" preserveAspectRatio="xMidYMid meet" className="mx-auto block h-auto w-full" style={{ maxHeight: size }}>
        <Body />
        <Muscles parts={parts} levels={levels} selected={selected} onSelect={onSelect} />
      </svg>
      <figcaption className="mt-0.5 text-[11px] font-semibold uppercase tracking-widest text-muted">{caption}</figcaption>
    </figure>
  );
  return (
    <div>
      <div className="mx-auto flex justify-center gap-3">
        {figure(FRONT, 'Frente')}
        {figure(BACK, 'Espalda')}
      </div>
      <p className="sr-only">{summary(levels)}</p>
    </div>
  );
}

/** Leyenda de los tres niveles (Ligero · Medio · Intenso), con la rampa única de la sección. */
export function MuscleLegend({ className = '' }: { className?: string }) {
  return (
    <div className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-[12px] text-ink2 ${className}`} aria-hidden="true">
      {([1, 2, 3] as const).map((l) => (
        <span key={l} className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-full shadow-[inset_0_0_0_1px_var(--line)]" style={{ background: FILL[l] }} />{LEVEL_LABEL[l]}</span>
      ))}
    </div>
  );
}

/** Punto de color de un nivel, para acompañar a un texto (el texto nunca lleva el color). */
export const LevelDot = ({ level }: { level: MuscleLevel }) => <i className="inline-block h-2 w-2 flex-none rounded-full" style={{ background: FILL[level] }} aria-hidden="true" />;

/** Figura pequeña (frente y espalda juntas) para las filas de una lista. Decorativa: el texto de al lado dice lo mismo. */
export function MuscleMini({ levels, height = 46 }: { levels: MuscleLevels; height?: number }) {
  // A este tamaño el trazado real del cuello son dos píxeles: se engorda para que la miniatura diga algo.
  const neckLevel = levels.cuello ?? 0;
  const neck = neckLevel > 0 ? <ellipse cx={HEAD.cx} cy={HEAD.cy + HEAD.ry + 9} rx={17} ry={13} fill={FILL[neckLevel]} stroke="var(--surface)" strokeWidth={2} /> : null;
  return (
    <svg viewBox={`0 0 ${MAP_WIDTH * 2 - 40} ${MAP_HEIGHT}`} aria-hidden="true" className="block flex-none" style={{ height, width: (height * (MAP_WIDTH * 2 - 40)) / MAP_HEIGHT }}>
      <g transform="translate(-20,0)"><Body /><Muscles parts={FRONT} levels={levels} />{neck}</g>
      <g transform={`translate(${MAP_WIDTH - 60},0)`}><Body /><Muscles parts={BACK} levels={levels} />{neck}</g>
    </svg>
  );
}
