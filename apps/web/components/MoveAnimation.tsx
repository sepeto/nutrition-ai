'use client';
// «Cómo se hace»: animación propia de un movimiento, en bucle, hecha solo con SVG + CSS (ni vídeos ni librerías).
// Una figura articulada vista de lado: cada hueso es un grupo anidado que gira con sus fotogramas clave, generados
// a partir de las posturas de lib/moveFrames.ts. Los músculos que trabajan van resaltados en el rojo del ejercicio
// (principal --move, de apoyo --move2). Botón de pausa; con «reducir movimiento» se enseñan dos posiciones fijas.
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { MoveAnimationId, MuscleId } from '@nutrition/shared';
import { BAR, BONES, MOVES, SAMPLES, SEAT_HIP, STAGE, sampleFrames, toFrame, type Frame, type Move } from '@/lib/moveFrames';

const BONE_KEYS = ['upperArm', 'forearm', 'thigh', 'shin', 'foot'] as const;
type Side = 'near' | 'far';
/** Giro de cada articulación RESPECTO a su hueso padre (los grupos van anidados), más dónde está la cadera. */
type Joints = Record<string, number> & { x: number; y: number };

function joints(f: Frame): Joints {
  const j: Joints = { x: f.root[0], y: f.root[1], lowTorso: f.lowTorso, upTorso: f.upTorso - f.lowTorso, neck: f.neck - f.upTorso };
  for (const s of ['near', 'far'] as const) {
    j[`${s}-upperArm`] = f[s].upperArm - f.upTorso;
    j[`${s}-forearm`] = f[s].forearm - f[s].upperArm;
    j[`${s}-thigh`] = f[s].thigh;
    j[`${s}-shin`] = f[s].shin - f[s].thigh;
    j[`${s}-foot`] = f[s].foot - f[s].shin;
  }
  return j;
}

const n = (v: number) => Math.round(v * 100) / 100;

/** Los @keyframes de un movimiento: uno por articulación y otro para el desplazamiento de la cadera. */
function keyframesCss(id: MoveAnimationId, frames: Frame[]): string {
  const all = frames.map(joints);
  const names = Object.keys(all[0]!).filter((k) => k !== 'x' && k !== 'y');
  const pct = (i: number) => `${n((i / SAMPLES) * 100)}%`;
  const blocks = names.map((name) => `@keyframes mv-${id}-${name}{${all.map((j, i) => `${pct(i)}{transform:rotate(${n(j[name]!)}deg)}`).join('')}}`);
  blocks.push(`@keyframes mv-${id}-root{${all.map((j, i) => `${pct(i)}{transform:translate(${n(j.x)}px,${n(j.y)}px)}`).join('')}}`);
  return blocks.join('\n');
}

/** Cómo se coloca cada grupo: con su animación CSS, o fijo en un fotograma (posiciones estáticas). */
type Placer = (name: string) => { className?: string; style?: CSSProperties; transform?: string };

const animatedPlacer = (id: MoveAnimationId): Placer => (name) => ({ className: 'mv-joint', style: { animationName: `mv-${id}-${name}` } });
const stillPlacer = (j: Joints): Placer => (name) => ({ transform: name === 'root' ? `translate(${n(j.x)},${n(j.y)})` : `rotate(${n(j[name]!)})` });

/** Grupo articulado: se traslada (fijo) hasta su articulación y gira según `place`. */
function Joint({ at = 0, name, place, children }: { at?: number; name: string; place: Placer; children?: ReactNode }) {
  return <g transform={at ? `translate(0,${at})` : undefined}><g {...place(name)}>{children}</g></g>;
}

type Tone = 'primary' | 'secondary' | null;
const TONE = { primary: 'var(--move)', secondary: 'var(--move2)' } as const;

/**
 * Un hueso: línea redondeada de `len` hacia abajo y, encima, la franja del músculo que trabaja. En el sistema del
 * hueso, +x es la cara delantera del miembro (en el tronco, que apunta hacia arriba, es la espalda).
 */
function Bone({ len, width, color, plus, minus }: { len: number; width: number; color: string; plus?: Tone; minus?: Tone }) {
  const stripe = (tone: Tone | undefined, side: 1 | -1) => tone && (
    <line x1={side * width * 0.2} x2={side * width * 0.2} y1={width * 0.3} y2={len - width * 0.3} stroke={TONE[tone]} strokeWidth={width * 0.46} strokeLinecap="round" />
  );
  return (
    <>
      <line x1={0} x2={0} y1={0} y2={len} stroke={color} strokeWidth={width} strokeLinecap="round" />
      {stripe(plus, 1)}
      {stripe(minus, -1)}
    </>
  );
}

function Figure({ move, place, tone }: { move: Move; place: Placer; tone: (m: MuscleId) => Tone }) {
  const B = BONES;
  const has = (p: string) => move.props.includes(p as Move['props'][number]);
  const hand = (color: string) => (
    <>
      <circle cx={0} cy={B.forearm} r={has('gloves') ? 6.5 : 4.8} fill={has('gloves') ? 'var(--ink2)' : color} />
      {has('dumbbell') && <><circle cx={0} cy={B.forearm} r={7} fill="var(--ink2)" /><circle cx={0} cy={B.forearm} r={2.4} fill="var(--surface2)" /></>}
    </>
  );
  // Cada cadena repite los grupos del tronco (vacíos) para poder ordenar por capas: brazo y pierna de detrás,
  // tronco, y pierna y brazo de delante.
  const armChain = (side: Side, color: string) => (
    <Joint name="root" place={place}>
      <Joint name="lowTorso" place={place}>
        <Joint at={B.lowTorso} name="upTorso" place={place}>
          <Joint at={B.upTorso} name={`${side}-upperArm`} place={place}>
            <Bone len={B.upperArm} width={10} color={color} plus={side === 'near' ? tone('biceps') : null} minus={side === 'near' ? tone('triceps') : null} />
            {side === 'near' && <circle cx={0} cy={0} r={7.2} fill={tone('hombros') ? TONE[tone('hombros')!] : color} />}
            <Joint at={B.upperArm} name={`${side}-forearm`} place={place}>
              <Bone len={B.forearm} width={8.5} color={color} plus={side === 'near' ? tone('antebrazos') : null} />
              {hand(color)}
            </Joint>
          </Joint>
        </Joint>
      </Joint>
    </Joint>
  );
  const legChain = (side: Side, color: string) => (
    <Joint name="root" place={place}>
      <Joint name={`${side}-thigh`} place={place}>
        <Bone len={B.thigh} width={13.5} color={color} plus={side === 'near' ? tone('cuadriceps') : null} minus={side === 'near' ? tone('isquios') : null} />
        <Joint at={B.thigh} name={`${side}-shin`} place={place}>
          <Bone len={B.shin} width={10.5} color={color} minus={side === 'near' ? tone('gemelos') : null} />
          <Joint at={B.shin} name={`${side}-foot`} place={place}>
            <line x1={0} x2={0} y1={0} y2={B.foot} stroke={color} strokeWidth={8} strokeLinecap="round" />
          </Joint>
        </Joint>
      </Joint>
    </Joint>
  );
  const back = tone('dorsales') ?? tone('trapecio');
  return (
    <>
      {armChain('far', 'var(--fig-far)')}
      {legChain('far', 'var(--fig-far)')}
      <Joint name="root" place={place}>
        <Joint name="lowTorso" place={place}>
          <Bone len={B.lowTorso} width={21} color="var(--fig)" plus={tone('lumbares')} minus={tone('abdominales')} />
          {tone('gluteos') && <circle cx={4} cy={1} r={8.5} fill={TONE[tone('gluteos')!]} />}
          <Joint at={B.lowTorso} name="upTorso" place={place}>
            <Bone len={B.upTorso} width={23} color="var(--fig)" plus={back} minus={tone('pecho')} />
            <Joint at={B.upTorso} name="neck" place={place}>
              <line x1={0} x2={0} y1={0} y2={B.neck} stroke="var(--fig)" strokeWidth={8.5} strokeLinecap="round" />
              <circle cx={0} cy={B.neck} r={10} fill="var(--fig)" />
            </Joint>
          </Joint>
        </Joint>
      </Joint>
      {legChain('near', 'var(--fig)')}
      {armChain('near', 'var(--fig)')}
    </>
  );
}

/** Suelo, esterilla, barra y banco: lo que no se mueve. */
function Scenery({ move }: { move: Move }) {
  const F = STAGE.floor;
  return (
    <g>
      {move.props.includes('bar') && <><line x1={BAR[0]} x2={BAR[0]} y1={0} y2={BAR[1] - 4} stroke="var(--axis)" strokeWidth={3} /><circle cx={BAR[0]} cy={BAR[1]} r={4} fill="var(--ink2)" /></>}
      {move.props.includes('bench') && (
        <g stroke="var(--axis)" strokeLinecap="round">
          <line x1={SEAT_HIP[0] - 18} x2={SEAT_HIP[0] + 26} y1={SEAT_HIP[1] + 14} y2={SEAT_HIP[1] + 14} strokeWidth={6} />
          <line x1={SEAT_HIP[0] - 10} x2={SEAT_HIP[0] - 10} y1={SEAT_HIP[1] + 17} y2={F - 1} strokeWidth={3} />
          <line x1={SEAT_HIP[0] + 18} x2={SEAT_HIP[0] + 18} y1={SEAT_HIP[1] + 17} y2={F - 1} strokeWidth={3} />
        </g>
      )}
      {move.props.includes('mat') && <rect x={24} y={F} width={192} height={4.5} rx={2.2} fill="var(--axis)" />}
      {move.props.includes('floor') && <line x1={14} x2={STAGE.width - 14} y1={F + 0.75} y2={F + 0.75} stroke="var(--axis)" strokeWidth={1.5} strokeLinecap="round" />}
    </g>
  );
}

/**
 * `primary` y `secondary` son los músculos del ejercicio (de la API): deciden qué partes de la figura van en rojo.
 * `cues` = false quita las indicaciones de técnica (para usos compactos).
 */
export function MoveAnimation({ id, primary, secondary, cues = true, className = '' }: {
  id: MoveAnimationId; primary: readonly MuscleId[]; secondary: readonly MuscleId[]; cues?: boolean; className?: string;
}) {
  const move = MOVES[id];
  const [paused, setPaused] = useState(false);
  const css = useMemo(() => keyframesCss(id, sampleFrames(move)), [id, move]);
  const stills = useMemo(() => move.still.map((p) => joints(toFrame(move.pose(p)))), [move]);
  const tone = (m: MuscleId): Tone => (primary.includes(m) ? 'primary' : secondary.includes(m) ? 'secondary' : null);
  const viewBox = `0 0 ${STAGE.width} ${STAGE.height}`;
  const frame = 'block h-auto w-full';

  return (
    <div className={className}>
      <div className={`relative overflow-hidden rounded-2xl bg-surface2 ${paused ? 'mv-paused' : ''}`} style={{ '--mv-s': `${move.seconds}s` } as CSSProperties}>
        <style>{css}</style>
        <svg viewBox={viewBox} role="img" aria-label={`Animación: ${move.title}`} className={`mv-anim ${frame}`}>
          <Scenery move={move} />
          <Figure move={move} place={animatedPlacer(id)} tone={tone} />
        </svg>
        {/* Con «reducir movimiento»: las dos posiciones del gesto, quietas, una al lado de otra. */}
        <div className="mv-still">
          <div className="grid grid-cols-2">
            {stills.map((j, i) => (
              <figure key={i} className="m-0 min-w-0 pb-1.5 text-center">
                <svg viewBox={viewBox} role="img" aria-label={`${move.title}: ${move.stillLabels[i]}`} className={frame}>
                  <Scenery move={move} />
                  <Figure move={move} place={stillPlacer(j)} tone={tone} />
                </svg>
                <figcaption className="text-[11.5px] font-semibold text-ink2">{i + 1}. {move.stillLabels[i]}</figcaption>
              </figure>
            ))}
          </div>
        </div>
        <button type="button" className="mv-pause absolute right-0 top-0 grid h-11 w-11 place-items-center text-[10px] text-ink2" onClick={() => setPaused(!paused)}
          aria-pressed={paused} aria-label={paused ? 'Reanudar la animación' : 'Pausar la animación'}>
          <span className="grid h-7 w-7 place-items-center rounded-full border border-line bg-surface" aria-hidden>{paused ? '▶' : '❚❚'}</span>
        </button>
      </div>
      {cues && (
        <ol className="mt-2.5 flex flex-col gap-1.5 text-[13.5px] text-ink2">
          {move.cues.map((c, i) => (
            <li key={c} className="flex gap-2"><b className="grid h-5 w-5 flex-none place-items-center rounded-full bg-surface2 text-[11.5px] tabular-nums text-ink">{i + 1}</b><span>{c}</span></li>
          ))}
        </ol>
      )}
    </div>
  );
}
