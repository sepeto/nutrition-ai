// Da volumen a las posturas planas de los movimientos (lib/moveFrames.ts) para poder girarlas: cada postura 2D se
// convierte en un esqueleto 3D separando los dos lados del cuerpo. Sin three ni DOM, con tests; lo pinta `scene.ts`.
// Mundo: X = la horizontal del dibujo, Y = arriba, Z = hacia quien mira. Con la cámara de frente (giro 0) se ve
// exactamente el dibujo plano; al girar aparece lo que el dibujo no podía enseñar.
import { BONES, STAGE, type Limb, type Move, type Pose, type Prop } from '../moveKit';
import type { MoveAnimationId } from '@nutrition/shared';

export type V3 = readonly [number, number, number];

/**
 * Desde dónde está dibujado el movimiento:
 *  - `side`: de perfil (lo normal). Los dos lados del cuerpo se separan en profundidad.
 *  - `front`: de frente (abrir brazos o piernas). Los dos lados ya están separados en el dibujo; solo se ensanchan.
 *  - `flat`: tumbado de lado, visto de frente. Un lado va encima del otro: no hay nada que separar.
 */
export type MoveView = 'side' | 'front' | 'flat';

const FRONT_VIEW: ReadonlySet<MoveAnimationId> = new Set([
  'lateralraise', 'pullapart', 'hipabduction', 'hipadduction', 'sidesteps', 'sidelunge', 'seatedabduction', 'seatedadduction',
  'kneesqueeze', 'armsopen', 'twist', 'neckroll', 'crossarm', 'sidebend', 'eartoshoulder',
]);
const FLAT_VIEW: ReadonlySet<MoveAnimationId> = new Set(['sideabduction', 'clam', 'reverseclam', 'innerraise', 'sideneck', 'sideplank', 'copenhagen']);
export const FRONT_VIEW_IDS = [...FRONT_VIEW];
export const FLAT_VIEW_IDS = [...FLAT_VIEW];

export const viewOf = (id: string): MoveView => (FRONT_VIEW.has(id as MoveAnimationId) ? 'front' : FLAT_VIEW.has(id as MoveAnimationId) ? 'flat' : 'side');

/**
 * Medio ancho de hombros y de caderas, en unidades del lienzo. De perfil las piernas se abren un poco hacia abajo
 * (rodilla y pie): el dibujo plano no dice a qué ancho van los pies, y juntos del todo no es como se hace casi nada.
 */
export const HALF = { shoulder: 13, hip: 8, knee: 10, foot: 12 };
/** Centro horizontal del lienzo: pasa a ser X = 0. */
const CX = STAGE.width / 2;

export interface Arm3 { shoulder: V3; elbow: V3; hand: V3 }
export interface Leg3 { hip: V3; knee: V3; ankle: V3; toe: V3 }
export interface Pose3 {
  hip: V3; waist: V3; chest: V3; head: V3;
  arms: { near: Arm3; far: Arm3 };
  legs: { near: Leg3; far: Leg3 };
}

/** Punto del dibujo → mundo, con un desplazamiento lateral (`dx`) o en profundidad (`dz`). */
const at = (p: readonly [number, number], dx = 0, dz = 0): V3 => [p[0] - CX + dx, STAGE.floor - p[1], dz];

export function liftPose(pose: Pose, view: MoveView): Pose3 {
  const arm = (limb: Limb, s: 1 | -1): Arm3 => {
    // De perfil el brazo entero se va a su lado en profundidad; de frente, hacia su lado del dibujo.
    const dx = view === 'front' ? s * HALF.shoulder : 0;
    const dz = view === 'side' ? s * HALF.shoulder : 0;
    return { shoulder: at(pose.shoulder, dx, dz), elbow: at(limb.elbow, dx, dz), hand: at(limb.hand, dx, dz) };
  };
  const leg = (limb: Limb, s: 1 | -1): Leg3 => {
    if (view === 'side') {
      return { hip: at(pose.hip, 0, s * HALF.hip), knee: at(limb.knee, 0, s * HALF.knee), ankle: at(limb.ankle, 0, s * HALF.foot), toe: at(limb.toe, 0, s * HALF.foot) };
    }
    if (view === 'flat') return { hip: at(pose.hip), knee: at(limb.knee), ankle: at(limb.ankle), toe: at(limb.toe) };
    // De frente: la cadera se ensancha y el pie se queda donde está dibujado; la punta, que el dibujo abre hacia
    // fuera porque no tiene otra forma de enseñarla, apunta hacia quien mira.
    const ankle = at(limb.ankle);
    return { hip: at(pose.hip, s * HALF.hip), knee: at(limb.knee, s * HALF.hip * 0.5), ankle, toe: [ankle[0], Math.max(ankle[1] - 3, 1.5), BONES.foot] };
  };
  return {
    hip: at(pose.hip), waist: at(pose.waist), chest: at(pose.shoulder), head: at(pose.head),
    arms: { near: arm(pose.near, 1), far: arm(pose.far, -1) },
    legs: { near: leg(pose.near, 1), far: leg(pose.far, -1) },
  };
}

// ── Vectores ─────────────────────────────────────────────────────────────────

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Hacia dónde mira la cara DELANTERA de un hueso que va de `from` a `to` (para pintar el músculo en su lado: bíceps
 * delante, tríceps detrás). De perfil es la perpendicular al hueso dentro del plano del dibujo, la misma cuenta que
 * hace el SVG (en el tronco, que apunta hacia arriba, sale la espalda: igual que allí). De frente y tumbado de lado,
 * el cuerpo mira a quien lo ve: la cara delantera es +Z, y en el tronco la espalda es −Z.
 */
export function frontOf(from: V3, to: V3, view: MoveView, torso = false): V3 {
  if (view !== 'side') return [0, 0, torso ? -1 : 1];
  const d = sub(to, from);
  const f: V3 = [-d[1], d[0], 0];
  return len(f) < 1e-6 ? [1, 0, 0] : norm(f);
}

/** Caja que contiene todo el ciclo de un movimiento ya en 3D (para encuadrar la cámara). */
export function moveBounds(move: Move, view: MoveView): { min: V3; max: V3 } {
  const min: [number, number, number] = [Infinity, 0, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const grow = (p: V3, r: number) => { for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i]!, p[i]! - r); max[i] = Math.max(max[i]!, p[i]! + r); } };
  for (let i = 0; i < 24; i++) {
    const p = liftPose(move.pose(i / 24), view);
    for (const pt of [p.hip, p.waist, p.chest, ...Object.values(p.arms).flatMap((a) => [a.shoulder, a.elbow, a.hand]), ...Object.values(p.legs).flatMap((l) => [l.hip, l.knee, l.ankle, l.toe])]) grow(pt, 8);
    grow(p.head, 11);
  }
  for (const l of move.lines ?? []) { grow(at([l[0], l[1]]), 3); grow(at([l[2], l[3]]), 3); }
  for (const d of move.dots ?? []) grow(at([d[0], d[1]]), d[2]);
  for (const e of move.extra ?? []) grow(at(e), 2);
  return { min, max };
}

export const has = (move: Move, prop: Prop) => move.props.includes(prop);
export { at as toWorld };
