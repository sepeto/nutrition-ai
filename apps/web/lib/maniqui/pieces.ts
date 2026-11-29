// Maniquí articulado: el cuerpo 3D detallado (lib/body3d) cortado en piezas rígidas, una por hueso, para poder moverlo
// con las posturas de los ejercicios. Aquí solo está el reparto: qué triángulo de la anatomía va con qué pieza. Sin
// three ni DOM, con tests; lo mueve `rig.ts` y lo pinta `scene.ts`.
// Metros, Y arriba; la figura en reposo mira a +Z y su lado izquierdo es +X (el sistema de anatomy.ts).
import type { MuscleId } from '@nutrition/shared';
import { LOFTS, PATCHES } from '../body3d/anatomy';
import { buildLoftMesh, buildPatch } from '../body3d/mesh';

export type V3 = readonly [number, number, number];

/** Articulaciones en reposo, del lado izquierdo (+X); el derecho es el espejo. Salen de las claves de anatomy.ts. */
export const REST = {
  hip0: [0, 0.93, 0], waist: [0, 1.168, 0.008], chest: [0, 1.428, -0.005], head: [0, 1.68, 0.012],
  shoulder: [0.208, 1.428, -0.01], elbow: [0.294, 1.125, 0.003], wrist: [0.346, 0.884, 0.048], palm: [0.36, 0.79, 0.068],
  hip: [0.1, 0.93, 0], knee: [0.096, 0.5, 0.006], ankle: [0.083, 0.058, -0.01],
} as const satisfies Record<string, V3>;

/** Metros por unidad del lienzo de las posturas (la figura plana mide unas 152 unidades; el cuerpo, 1,78 m). */
export const METERS_PER_UNIT = 0.0117;

export const SIDES = [{ key: 'L', sign: 1, limb: 'far' }, { key: 'R', sign: -1, limb: 'near' }] as const;
export type SideKey = (typeof SIDES)[number]['key'];
export type LimbPiece = 'upperArm' | 'forearm' | 'thigh' | 'shin' | 'foot';
export type PieceId = 'pelvis' | 'chest' | 'head' | `${LimbPiece}${SideKey}`;
export const PIECE_IDS: PieceId[] = ['pelvis', 'chest', 'head', ...SIDES.flatMap((s) => (['upperArm', 'forearm', 'thigh', 'shin', 'foot'] as const).map((p) => `${p}${s.key}` as PieceId))];

/** Una malla del maniquí: los triángulos de una pieza que comparten material (la piel, o un músculo). */
export interface PieceMesh { piece: PieceId; muscle: MuscleId | null; positions: Float32Array; indices: Uint32Array }

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** El corte del codo: un plano que cruza el brazo en la articulación. */
const ELBOW_AXIS = unit(sub(REST.wrist, REST.shoulder));

/** A qué pieza pertenece un punto de la anatomía, según el loft sobre el que está. */
export function pieceOf(loft: string, side: SideKey, c: V3): PieceId {
  switch (loft) {
    case 'torso': return c[1] < REST.waist[1] ? 'pelvis' : 'chest';
    case 'cuello': case 'cabeza': return 'head';
    case 'pie': return `foot${side}`;
    case 'pierna': return `${c[1] > REST.knee[1] ? 'thigh' : 'shin'}${side}`;
    default: {
      const a: V3 = [Math.abs(c[0]), c[1], c[2]];
      // El eje del brazo nace dentro del torso (clavícula): ese tramo es del pecho.
      if (a[0] < 0.19 && a[1] > 1.36) return 'chest';
      return `${dot(sub(a, REST.elbow), ELBOW_AXIS) < 0 ? 'upperArm' : 'forearm'}${side}`;
    }
  }
}

let cache: { meshes: PieceMesh[]; triangles: number } | null = null;

/** Todas las mallas del maniquí, en coordenadas de reposo. Se calcula una vez (son los mismos datos para cualquier movimiento). */
export function buildPieces(): { meshes: PieceMesh[]; triangles: number } {
  if (cache) return cache;
  const buckets = new Map<string, { piece: PieceId; muscle: MuscleId | null; positions: number[]; indices: number[] }>();
  let triangles = 0;
  const add = (positions: Float32Array, indices: Uint32Array, loft: string, side: SideKey, muscle: MuscleId | null, whole: boolean, force: LimbPiece | null = null) => {
    const at = (i: number): V3 => [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!];
    let fixed: PieceId | null = force ? `${force}${side}` : null;
    if (whole && !fixed) {
      // Los parches de brazo y pierna van enteros con su hueso (un bíceps no se parte por el codo).
      const n = positions.length / 3;
      const c = [0, 0, 0];
      for (let i = 0; i < n; i++) { const p = at(i); c[0]! += p[0] / n; c[1]! += p[1] / n; c[2]! += p[2] / n; }
      fixed = pieceOf(loft, side, [c[0]!, c[1]!, c[2]!]);
    }
    const remap = new Map<string, Map<number, number>>();
    for (let t = 0; t < indices.length; t += 3) {
      const tri = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
      const [a, b, c] = [at(tri[0]!), at(tri[1]!), at(tri[2]!)];
      const piece = fixed ?? pieceOf(loft, side, [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]);
      const key = `${piece}|${muscle ?? ''}`;
      let bucket = buckets.get(key);
      if (!bucket) buckets.set(key, (bucket = { piece, muscle, positions: [], indices: [] }));
      let map = remap.get(key);
      if (!map) remap.set(key, (map = new Map()));
      for (const i of tri) {
        let j = map.get(i);
        if (j === undefined) {
          j = bucket.positions.length / 3;
          bucket.positions.push(...at(i));
          map.set(i, j);
        }
        bucket.indices.push(j);
      }
      triangles++;
    }
  };
  const mirror = (positions: Float32Array, indices: Uint32Array) => {
    const p = new Float32Array(positions);
    for (let i = 0; i < p.length; i += 3) p[i] = -p[i]!;
    const ix = new Uint32Array(indices);
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]!; ix[i + 1] = ix[i + 2]!; ix[i + 2] = t; }
    return { p, ix };
  };
  for (const spec of LOFTS) {
    const m = buildLoftMesh(spec);
    add(m.positions, m.indices, spec.id, 'L', null, false);
    if (spec.mirror) { const r = mirror(m.positions, m.indices); add(r.p, r.ix, spec.id, 'R', null, false); }
  }
  for (const spec of PATCHES) {
    const m = buildPatch(spec);
    const whole = spec.loft === 'brazo' || spec.loft === 'pierna';
    // La rótula va con la tibia: al doblar la rodilla se queda delante, no encima del muslo.
    const force = spec.id === 'rotula' ? 'shin' : null;
    add(m.positions, m.indices, spec.loft, 'L', spec.muscle, whole, force);
    const r = mirror(m.positions, m.indices);
    add(r.p, r.ix, spec.loft, 'R', spec.muscle, whole, force);
  }
  cache = { meshes: [...buckets.values()].map((b) => ({ piece: b.piece, muscle: b.muscle, positions: new Float32Array(b.positions), indices: new Uint32Array(b.indices) })), triangles };
  return cache;
}
