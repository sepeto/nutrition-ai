'use client';
// «Cómo se hace»: animación propia de un movimiento, en bucle, hecha solo con SVG + CSS (ni vídeos ni librerías).
// Una figura articulada vista de lado: cada hueso es un grupo anidado que gira con sus fotogramas clave, generados
// a partir de las posturas de lib/moveFrames.ts. Es de la misma familia que el visor 3D: marco oscuro con su degradado,
// figura en azul holograma con contorno cian y los músculos que trabajan con la rampa única de intensidad (principal
// --m3, de apoyo --m1). Botón de pausa; con «reducir movimiento» se enseñan dos posiciones fijas.
// `MoveThumb` es la miniatura para las listas: las dos posiciones del gesto alternándose, dibujadas con trazos sueltos
// (sin articulaciones ni fotogramas clave), para que una lista de doscientos ejercicios no pese.
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { MuscleId } from '@nutrition/shared';
import { MoveAnimation3D } from './MoveAnimation3D';
import { viewOf } from '@/lib/move3d/lift';
import { BENCH_TOP, BONES, PULL_BAR, ROPE, SAMPLES, SEAT_HIP, STAGE, moveFor, moveViewBox, sampleFrames, toFrame, type Frame, type Move, type P, type Pose } from '@/lib/moveFrames';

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
function keyframesCss(id: string, frames: Frame[]): string {
  const all = frames.map(joints);
  const names = Object.keys(all[0]!).filter((k) => k !== 'x' && k !== 'y');
  const pct = (i: number) => `${n((i / SAMPLES) * 100)}%`;
  const blocks = names.map((name) => `@keyframes mv-${id}-${name}{${all.map((j, i) => `${pct(i)}{transform:rotate(${n(j[name]!)}deg)}`).join('')}}`);
  blocks.push(`@keyframes mv-${id}-root{${all.map((j, i) => `${pct(i)}{transform:translate(${n(j.x)}px,${n(j.y)}px)}`).join('')}}`);
  return blocks.join('\n');
}

/** Cómo se coloca cada grupo: con su animación CSS, o fijo en un fotograma (posiciones estáticas). */
type Placer = (name: string) => { className?: string; style?: CSSProperties; transform?: string };

const animatedPlacer = (id: string): Placer => (name) => ({ className: 'mv-joint', style: { animationName: `mv-${id}-${name}` } });
const stillPlacer = (j: Joints): Placer => (name) => ({ transform: name === 'root' ? `translate(${n(j.x)},${n(j.y)})` : `rotate(${n(j[name]!)})` });

/** Grupo articulado: se traslada (fijo) hasta su articulación y gira según `place`. */
function Joint({ at = 0, name, place, children }: { at?: number; name: string; place: Placer; children?: ReactNode }) {
  return <g transform={at ? `translate(0,${at})` : undefined}><g {...place(name)}>{children}</g></g>;
}

type Tone = 'primary' | 'secondary' | null;
/** Músculos que trabajan, con la rampa única de la sección: principal = intenso, de apoyo = ligero. */
const TONE = { primary: 'var(--m3)', secondary: 'var(--m1)' } as const;
/** Colores del holograma (fijos: el marco es siempre oscuro, como el visor 3D, también con la app en claro). */
const HOLO = { near: '#1f5687', far: '#143a5e', line: '#62d6ff', prop: '#9fc4e6', floor: 'rgba(98, 214, 255, 0.45)' } as const;
/** El mismo fondo que el visor 3D (`Body3D`). */
export const MOVE_FRAME_BG = 'radial-gradient(120% 70% at 50% 18%, #17304c 0%, #0b1626 46%, #05080f 100%)';

/** Dónde se recuerda si los movimientos se ven planos o en 3D. */
const VIEW_KEY = 'nai-move-view';
type MoveViewMode = 'flat' | '3d' | 'maniqui';
const MOVE_VIEW_MODES: { id: MoveViewMode; label: string }[] = [{ id: 'flat', label: 'Plano' }, { id: '3d', label: '3D' }, { id: 'maniqui', label: 'Maniquí' }];

/** Grosor del contorno cian, en unidades del lienzo. */
const EDGE = 1.1;
/**
 * Cada capa de la figura se dibuja dos veces con los mismos giros: primero su silueta engordada en cian (`edge`) y
 * encima el relleno. Así el contorno sale sin filtros SVG, que obligaban a repintar cada fotograma y se atascaban.
 */
type Pass = 'edge' | 'fill';

/**
 * Un hueso: línea redondeada de `len` hacia abajo y, encima, la franja del músculo que trabaja. En el sistema del
 * hueso, +x es la cara delantera del miembro (en el tronco, que apunta hacia arriba, es la espalda).
 */
function Bone({ len, width, color, plus, minus, pass }: { len: number; width: number; color: string; plus?: Tone; minus?: Tone; pass: Pass }) {
  if (pass === 'edge') return <line x1={0} x2={0} y1={0} y2={len} stroke={HOLO.line} strokeWidth={width + EDGE * 2} strokeLinecap="round" />;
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

/** Círculo (cabeza, hombro, mano): en la pasada de contorno, el mismo un poco mayor y en cian. */
const Dot = ({ cy = 0, r, color, pass }: { cy?: number; r: number; color: string; pass: Pass }) =>
  <circle cx={0} cy={cy} r={pass === 'edge' ? r + EDGE : r} fill={pass === 'edge' ? HOLO.line : color} />;

/** `ropeAt`: instante del ciclo en que se pinta la comba quieta (posiciones fijas); sin él, gira con su animación. */
function Figure({ move, place, tone, ropeAt }: { move: Move; place: Placer; tone: (m: MuscleId) => Tone; ropeAt?: number }) {
  const B = BONES;
  const has = (p: string) => move.props.includes(p as Move['props'][number]);
  const hand = (color: string, pass: Pass) => (
    <>
      <Dot cy={B.forearm} r={has('gloves') ? 6.5 : 4.8} color={has('gloves') ? HOLO.prop : color} pass={pass} />
      {has('dumbbell') && <><Dot cy={B.forearm} r={7} color={HOLO.prop} pass={pass} />{pass === 'fill' && <circle cx={0} cy={B.forearm} r={2.4} fill="#0b1626" />}</>}
      {/* Barra con discos vista de canto: se ve el disco, con su buje. */}
      {has('plate') && <><Dot cy={B.forearm} r={12.5} color={HOLO.prop} pass={pass} />{pass === 'fill' && <><circle cx={0} cy={B.forearm} r={9} fill="none" stroke="#0b1626" strokeWidth={1.2} opacity={0.5} /><circle cx={0} cy={B.forearm} r={3} fill="#0b1626" /></>}</>}
    </>
  );
  // Cada cadena repite los grupos del tronco (vacíos) para poder ordenar por capas: brazo y pierna de detrás,
  // tronco, y pierna y brazo de delante.
  const armChain = (side: Side, color: string, pass: Pass) => (
    <Joint name="root" place={place}>
      <Joint name="lowTorso" place={place}>
        <Joint at={B.lowTorso} name="upTorso" place={place}>
          <Joint at={B.upTorso} name={`${side}-upperArm`} place={place}>
            <Bone pass={pass} len={B.upperArm} width={10} color={color} plus={side === 'near' ? tone('biceps') : null} minus={side === 'near' ? tone('triceps') : null} />
            {side === 'near' && <Dot r={7.2} color={tone('hombros') ? TONE[tone('hombros')!] : color} pass={pass} />}
            <Joint at={B.upperArm} name={`${side}-forearm`} place={place}>
              <Bone pass={pass} len={B.forearm} width={8.5} color={color} plus={side === 'near' ? tone('antebrazos') : null} />
              {hand(color, pass)}
            </Joint>
          </Joint>
        </Joint>
      </Joint>
    </Joint>
  );
  const legChain = (side: Side, color: string, pass: Pass) => (
    <Joint name="root" place={place}>
      <Joint name={`${side}-thigh`} place={place}>
        <Bone pass={pass} len={B.thigh} width={13.5} color={color} plus={side === 'near' ? tone('cuadriceps') : null} minus={side === 'near' ? tone('isquios') : null} />
        <Joint at={B.thigh} name={`${side}-shin`} place={place}>
          <Bone pass={pass} len={B.shin} width={10.5} color={color} minus={side === 'near' ? tone('gemelos') : null} />
          <Joint at={B.shin} name={`${side}-foot`} place={place}>
            <Bone pass={pass} len={B.foot} width={8} color={color} />
          </Joint>
        </Joint>
      </Joint>
    </Joint>
  );
  const back = tone('dorsales') ?? tone('trapecio');
  const torso = (pass: Pass) => (
    <Joint name="root" place={place}>
      <Joint name="lowTorso" place={place}>
        <Bone pass={pass} len={B.lowTorso} width={21} color={HOLO.near} plus={tone('lumbares')} minus={tone('abdominales')} />
        {/* Glúteo: una franja corta en la cara de atrás de la cadera, dentro de la silueta (antes era una bola superpuesta). */}
        {pass === 'fill' && tone('gluteos') && <line x1={5} x2={5} y1={-1} y2={7} stroke={TONE[tone('gluteos')!]} strokeWidth={8.5} strokeLinecap="round" />}
        <Joint at={B.lowTorso} name="upTorso" place={place}>
          <Bone pass={pass} len={B.upTorso} width={23} color={HOLO.near} plus={back} minus={tone('pecho')} />
          <Joint at={B.upTorso} name="neck" place={place}>
            <Bone pass={pass} len={B.neck} width={8.5} color={HOLO.near} />
            <Dot cy={B.neck} r={10} color={HOLO.near} pass={pass} />
          </Joint>
        </Joint>
      </Joint>
    </Joint>
  );
  const layer = (key: string, draw: (pass: Pass) => ReactNode, far = false) => <g key={key} opacity={far ? 0.85 : 1}>{draw('edge')}{draw('fill')}</g>;
  // Comba: vista de lado es un arco que gira alrededor de los puños; va colgada de la cadera para saltar con la figura.
  // Arriba en p = 0 y bajo los pies en p = 0,5 (el instante del salto).
  const rope = has('rope') && (
    <Joint key="rope" name="root" place={place}>
      <g transform={`translate(${ROPE.hand[0]},${ROPE.hand[1]})`}>
        <g {...(ropeAt === undefined ? { className: 'mv-joint', style: { animationName: 'mv-rope' } } : { transform: `rotate(${n(180 + 360 * ropeAt)})` })}>
          <path d={`M0 0 Q 9 ${ROPE.radius * 0.55} 0 ${ROPE.radius}`} fill="none" stroke={HOLO.line} strokeWidth={2.2} strokeLinecap="round" />
        </g>
      </g>
    </Joint>
  );
  return (
    <>
      {layer('far-arm', (pass) => armChain('far', HOLO.far, pass), true)}
      {layer('far-leg', (pass) => legChain('far', HOLO.far, pass), true)}
      {layer('torso', torso)}
      {layer('near-leg', (pass) => legChain('near', HOLO.near, pass))}
      {layer('near-arm', (pass) => armChain('near', HOLO.near, pass))}
      {rope}
    </>
  );
}

/** Suelo, esterilla y banco: lo que no se mueve. El suelo cruza todo el marco, sea cual sea el encuadre. */
function Scenery({ move }: { move: Move }) {
  const F = STAGE.floor;
  return (
    <g>
      {move.props.includes('bench') && (() => {
        const { x0, x1 } = move.bench ?? { x0: SEAT_HIP[0] - 18, x1: SEAT_HIP[0] + 26 };
        return (
          <g stroke={HOLO.prop} strokeLinecap="round" opacity={0.7}>
            <line x1={x0} x2={x1} y1={BENCH_TOP + 3} y2={BENCH_TOP + 3} strokeWidth={6} />
            <line x1={x0 + 8} x2={x0 + 8} y1={BENCH_TOP + 6} y2={F - 1} strokeWidth={3} />
            <line x1={x1 - 8} x2={x1 - 8} y1={BENCH_TOP + 6} y2={F - 1} strokeWidth={3} />
          </g>
        );
      })()}
      {/* Barra de dominadas: un poste, su brazo y la barra vista de canto, donde agarran las manos. */}
      {move.props.includes('bar') && (
        <g stroke={HOLO.prop} strokeLinecap="round" opacity={0.7}>
          <line x1={PULL_BAR[0] + 40} x2={PULL_BAR[0] + 40} y1={PULL_BAR[1] - 8} y2={F - 1} strokeWidth={4} />
          <line x1={PULL_BAR[0]} x2={PULL_BAR[0] + 40} y1={PULL_BAR[1]} y2={PULL_BAR[1]} strokeWidth={3} />
          <line x1={PULL_BAR[0] + 26} x2={PULL_BAR[0] + 54} y1={F - 1} y2={F - 1} strokeWidth={4} />
        </g>
      )}
      {/* Atrezo propio del movimiento: pared, poste, respaldo, cajón (tramos) y balón o ruedas (aros). */}
      {move.lines?.map((l, i) => <line key={`l${i}`} x1={l[0]} y1={l[1]} x2={l[2]} y2={l[3]} stroke={HOLO.prop} strokeWidth={l[4] ?? 3} strokeLinecap="round" opacity={0.7} />)}
      {move.dots?.map((d, i) => <circle key={`d${i}`} cx={d[0]} cy={d[1]} r={d[2]} fill="none" stroke={HOLO.prop} strokeWidth={2.5} opacity={0.7} />)}
      {move.props.includes('mat') && <rect x={24} y={F} width={192} height={4.5} rx={2.2} fill={HOLO.prop} opacity={0.55} />}
      <line x1={-400} x2={STAGE.width + 400} y1={F + 0.75} y2={F + 0.75} stroke={HOLO.floor} strokeWidth={1.2} />
    </g>
  );
}

/**
 * `id` es la clave de animación del ejercicio (`ExerciseDTO.animation`); si no existe (o se retiró), no pinta nada.
 * `primary` y `secondary` son los músculos del ejercicio (de la API): deciden qué partes de la figura se iluminan.
 * `cues` = false quita las indicaciones de técnica (para usos compactos).
 */
export function MoveAnimation({ id, primary, secondary, cues = true, className = '' }: {
  id: string; primary: readonly MuscleId[]; secondary: readonly MuscleId[]; cues?: boolean; className?: string;
}) {
  const move = moveFor(id);
  const [paused, setPaused] = useState(false);
  // Plano, 3D (monigote) o maniquí: se recuerda en este dispositivo. Empieza plano (lo que pinta el servidor) y cambia al montar.
  const [chosen, setChosen] = useState<MoveViewMode>('flat');
  const [no3d, setNo3d] = useState(false);
  useEffect(() => {
    try { const saved = window.localStorage.getItem(VIEW_KEY); if (saved === '3d' || saved === 'maniqui') setChosen(saved); } catch { /* sin almacenamiento: plano */ }
  }, []);
  const choose = (next: MoveViewMode) => {
    setChosen(next);
    try { window.localStorage.setItem(VIEW_KEY, next); } catch { /* da igual */ }
  };
  // El maniquí solo sabe moverse con lo dibujado de perfil: en lo demás no se ofrece y, si era lo elegido, sale el 3D de siempre.
  const modes = MOVE_VIEW_MODES.filter((m) => m.id !== 'maniqui' || viewOf(id) === 'side');
  const mode: MoveViewMode = chosen === 'maniqui' && viewOf(id) !== 'side' ? '3d' : chosen;
  const css = useMemo(() => (move ? keyframesCss(id, sampleFrames(move)) : ''), [id, move]);
  const stills = useMemo(() => (move ? move.still.map((p) => joints(toFrame(move.pose(p)))) : []), [move]);
  const box = useMemo(() => (move ? moveViewBox(move) : null), [move]);
  if (!move || !box) return null;
  const tone = (m: MuscleId): Tone => (primary.includes(m) ? 'primary' : secondary.includes(m) ? 'secondary' : null);
  const viewBox = `${box.x} ${box.y} ${box.width} ${box.height}`;
  const frame = 'block h-auto w-full';
  return (
    <div className={className}>
      <div className={`relative overflow-hidden rounded-[20px] ${paused ? 'mv-paused' : ''}`}
        style={{ '--mv-s': `${move.seconds}s`, background: MOVE_FRAME_BG, boxShadow: 'inset 0 0 0 1px rgba(120, 205, 255, 0.16), inset 0 0 60px rgba(40, 120, 200, 0.12)' } as CSSProperties}>
        <style>{css}{move.props.includes('rope') ? '\n@keyframes mv-rope{from{transform:rotate(180deg)}to{transform:rotate(540deg)}}' : ''}</style>
        {mode !== 'flat' && !no3d ? (
          <MoveAnimation3D id={id} primary={primary} secondary={secondary} paused={paused} aspect={box.width / box.height} figure={mode === 'maniqui' ? 'maniqui' : 'monigote'} onUnavailable={() => setNo3d(true)} />
        ) : (
          <>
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
                      <Figure move={move} place={stillPlacer(j)} tone={tone} ropeAt={move.still[i]} />
                    </svg>
                    <figcaption className="text-[11.5px] font-semibold text-[#d7ecff]">{i + 1}. {move.stillLabels[i]}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </>
        )}
        {!no3d && (
          <div className="absolute left-2 top-2 inline-flex gap-0.5 rounded-full border border-[rgba(130,210,255,0.3)] bg-[rgba(10,22,38,0.62)] p-[3px]" role="group" aria-label="Cómo ver el movimiento">
            {modes.map((m) => (
              <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => choose(m.id)}
                className={`press min-h-8 rounded-full px-3 text-[12px] font-semibold ${mode === m.id ? 'bg-[#62d6ff] text-[#05080f]' : 'text-[#d7ecff]'}`}>{m.label}</button>
            ))}
          </div>
        )}
        <button type="button" className="mv-pause absolute right-0 top-0 grid h-11 w-11 place-items-center text-[10px] text-[#d7ecff]" onClick={() => setPaused(!paused)}
          aria-pressed={paused} aria-label={paused ? 'Reanudar la animación' : 'Pausar la animación'}>
          <span className="grid h-7 w-7 place-items-center rounded-full border border-[rgba(130,210,255,0.3)] bg-[rgba(10,22,38,0.62)]" aria-hidden>{paused ? '▶' : '❚❚'}</span>
        </button>
      </div>
      {cues && move.cues.length > 0 && (
        <ol className="mt-2.5 flex flex-col gap-1.5 text-[13.5px] text-ink2">
          {move.cues.map((c, i) => (
            <li key={c} className="flex gap-2"><b className="grid h-5 w-5 flex-none place-items-center rounded-full bg-surface2 text-[11.5px] tabular-nums text-ink">{i + 1}</b><span>{c}</span></li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Una postura con trazos sueltos (miniatura): brazo y pierna de detrás, tronco y cabeza, y pierna y brazo de delante. */
function StickPose({ pose, move }: { pose: Pose; move: Move }) {
  const path = (pts: P[], width: number, color: string, key: string) => (
    <polyline key={key} points={pts.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
  );
  const held = move.props.includes('plate') ? 11 : move.props.includes('dumbbell') ? 7 : move.props.includes('gloves') ? 6.5 : 0;
  const hand = (pt: P, key: string) => held > 0 && <circle key={key} cx={n(pt[0])} cy={n(pt[1])} r={held} fill={HOLO.prop} />;
  return (
    <>
      {path([pose.shoulder, pose.far.elbow, pose.far.hand], 9, HOLO.far, 'fa')}
      {hand(pose.far.hand, 'fh')}
      {path([pose.hip, pose.far.knee, pose.far.ankle, pose.far.toe], 12, HOLO.far, 'fl')}
      {path([pose.hip, pose.waist, pose.shoulder], 23, HOLO.near, 't')}
      {path([pose.shoulder, pose.head], 9, HOLO.near, 'n')}
      <circle cx={n(pose.head[0])} cy={n(pose.head[1])} r={11} fill={HOLO.near} stroke={HOLO.line} strokeWidth={1.6} />
      {path([pose.hip, pose.near.knee, pose.near.ankle, pose.near.toe], 12, HOLO.line, 'nl')}
      {path([pose.shoulder, pose.near.elbow, pose.near.hand], 9, HOLO.line, 'na')}
      {hand(pose.near.hand, 'nh')}
    </>
  );
}

/** Lo que necesita la miniatura de cada movimiento, calculado una sola vez. */
const THUMBS = new Map<string, { viewBox: string; poses: [Pose, Pose] } | null>();
function thumbOf(id: string, move: Move) {
  let t = THUMBS.get(id);
  if (t === undefined) {
    const box = moveViewBox(move);
    t = { viewBox: `${box.x} ${box.y} ${box.width} ${box.height}`, poses: [move.pose(move.still[0]), move.pose(move.still[1])] };
    THUMBS.set(id, t);
  }
  return t;
}

/**
 * Miniatura del movimiento para las filas de una lista: las dos posiciones que lo resumen, alternándose. Con «reducir
 * movimiento» no alterna: se ve la primera y, detrás y tenue, la segunda. Decorativa (el botón que la lleva dice qué es).
 */
export function MoveThumb({ id, width = 54 }: { id: string | null | undefined; width?: number }) {
  const move = moveFor(id);
  const thumb = move && id ? thumbOf(id, move) : null;
  if (!move || !thumb) return null;
  return (
    <span className="mv-thumb" style={{ width, height: (width * 3) / 4, background: MOVE_FRAME_BG }} aria-hidden="true">
      <svg viewBox={thumb.viewBox} className="block h-full w-full">
        <Scenery move={move} />
        <g className="mv-f2"><StickPose pose={thumb.poses[1]} move={move} /></g>
        <g className="mv-f1"><StickPose pose={thumb.poses[0]} move={move} /></g>
      </svg>
    </span>
  );
}
