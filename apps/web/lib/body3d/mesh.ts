// Genera la geometría del cuerpo 3D en arrays planos (sin three, sin WebGL): superficies «loft» para la base y parches
// abombados que siguen esa superficie para cada músculo. `scene.ts` los convierte en mallas; los tests los comprueban.
import type { MuscleId } from '@nutrition/shared';
import { LOFTS, PATCHES, type LoftSpec, type PatchSpec } from './anatomy';

export interface MeshData {
  positions: Float32Array;
  indices: Uint32Array;
}

export interface MusclePart extends MeshData {
  /** Nombre anatómico con el lado, p. ej. «deltoides medio (izq.)». */
  id: string;
  muscle: MuscleId;
  side: 'izq' | 'der';
  /** (u, v): u a través de las fibras, en metros; v a lo largo, 0-1. */
  uvs: Float32Array;
  /** 0 en el borde del parche, 1 en el vientre: peso de la hinchazón y sombra de la inserción. */
  bulge: Float32Array;
  /** Altura sobre la piel, normalizada: 0 donde el músculo asoma, 1 en el vientre, negativa bajo la piel. Da el contorno. */
  rise: Float32Array;
  /** Dirección de la fibra en cada vértice (unitaria), para el brillo anisótropo. */
  tangents: Float32Array;
}

type V3 = [number, number, number];

const DEG = Math.PI / 180;
/** Cuánto se hunde el borde del parche bajo la base, para que no asome ninguna rendija. */
const SINK = 0.001;

// ---------- Interpolación ----------

/** Tangentes de Catmull-Rom sobre estaciones no uniformes, planas en los extremos locales (no se pasa de frenada). */
function tangents(xs: number[], ys: number[]): number[] {
  const n = xs.length;
  const m = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    if (i === 0) m[i] = (ys[1]! - ys[0]!) / (xs[1]! - xs[0]!);
    else if (i === n - 1) m[i] = (ys[n - 1]! - ys[n - 2]!) / (xs[n - 1]! - xs[n - 2]!);
    else {
      const a = ys[i]! - ys[i - 1]!;
      const b = ys[i + 1]! - ys[i]!;
      m[i] = a * b <= 0 ? 0 : (ys[i + 1]! - ys[i - 1]!) / (xs[i + 1]! - xs[i - 1]!);
    }
  }
  return m;
}

interface Curve {
  xs: number[];
  channels: { ys: number[]; ms: number[] }[];
}

function makeCurve(rows: number[][]): Curve {
  const sorted = [...rows].sort((a, b) => a[0]! - b[0]!);
  const xs = sorted.map((r) => r[0]!);
  const channels: Curve['channels'] = [];
  for (let c = 1; c < sorted[0]!.length; c++) {
    const ys = sorted.map((r) => r[c]!);
    channels.push({ ys, ms: xs.length > 1 ? tangents(xs, ys) : [0] });
  }
  return { xs, channels };
}

function sampleCurve(curve: Curve, x: number, out: number[]): void {
  const { xs, channels } = curve;
  const n = xs.length;
  const xc = Math.min(xs[n - 1]!, Math.max(xs[0]!, x));
  let i = 0;
  while (i < n - 2 && xc > xs[i + 1]!) i++;
  const h = xs[i + 1]! - xs[i]!;
  const t = h > 0 ? (xc - xs[i]!) / h : 0;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  for (let c = 0; c < channels.length; c++) {
    const { ys, ms } = channels[c]!;
    out[c] = h00 * ys[i]! + h10 * h * ms[i]! + h01 * ys[i + 1]! + h11 * h * ms[i + 1]!;
  }
}

// ---------- Loft ----------

interface Loft {
  spec: LoftSpec;
  curve: Curve;
  s0: number;
  s1: number;
}

const loftCache = new Map<string, Loft>();

export function getLoft(id: string): Loft {
  let loft = loftCache.get(id);
  if (!loft) {
    const spec = LOFTS.find((l) => l.id === id);
    if (!spec) throw new Error(`Loft desconocido: ${id}`);
    const curve = makeCurve(spec.keys);
    loft = { spec, curve, s0: curve.xs[0]!, s1: curve.xs[curve.xs.length - 1]! };
    loftCache.set(id, loft);
  }
  return loft;
}

const tmpA: number[] = [];
const tmpB: number[] = [];
const tmpC: number[] = [];

function normalize(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Factor de cierre redondeado (0 en el polo, 1 fuera del casquete). */
function capScale(loft: Loft, s: number): number {
  const { capStart = 0, capEnd = 0 } = loft.spec;
  let k = 1;
  if (capStart > 0 && s < loft.s0 + capStart) {
    const x = Math.max(0, (s - loft.s0) / capStart);
    k *= Math.sqrt(Math.max(0, 1 - (1 - x) * (1 - x)));
  }
  if (capEnd > 0 && s > loft.s1 - capEnd) {
    const x = Math.max(0, (loft.s1 - s) / capEnd);
    k *= Math.sqrt(Math.max(0, 1 - (1 - x) * (1 - x)));
  }
  return k;
}

/** Punto de la superficie del loft en el ángulo `a` (radianes) y la estación `s`. Devuelve también el centro del eje. */
export function loftPoint(loft: Loft, a: number, s: number): { p: V3; c: V3 } {
  const sc = Math.min(loft.s1, Math.max(loft.s0, s));
  sampleCurve(loft.curve, sc, tmpA);
  const c: V3 = [tmpA[0]!, tmpA[1]!, tmpA[2]!];
  const rOut = tmpA[3]!;
  const rIn = tmpA[4]!;
  const rFront = tmpA[5]!;
  const rBack = tmpA[6]!;

  let o: V3 = [1, 0, 0];
  let f: V3 = [0, 0, 1];
  if (loft.spec.mode === 'curved') {
    const d = (loft.s1 - loft.s0) * 0.004;
    sampleCurve(loft.curve, Math.max(loft.s0, sc - d), tmpB);
    sampleCurve(loft.curve, Math.min(loft.s1, sc + d), tmpC);
    const t = normalize([tmpC[0]! - tmpB[0]!, tmpC[1]! - tmpB[1]!, tmpC[2]! - tmpB[2]!]);
    const ref = loft.spec.ref ?? [0, 0, 1];
    const k = ref[0] * t[0] + ref[1] * t[1] + ref[2] * t[2];
    f = normalize([ref[0] - k * t[0], ref[1] - k * t[1], ref[2] - k * t[2]]);
    o = cross(f, t);
  }

  const e = 2 / (loft.spec.squareness ?? 2);
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const k = capScale(loft, sc);
  const x = Math.sign(ca) * Math.pow(Math.abs(ca), e) * (ca >= 0 ? rOut : rIn) * k;
  const z = Math.sign(sa) * Math.pow(Math.abs(sa), e) * (sa >= 0 ? rFront : rBack) * k;
  return { p: [c[0] + o[0] * x + f[0] * z, c[1] + o[1] * x + f[1] * z, c[2] + o[2] * x + f[2] * z], c };
}

/** Normal exterior de la superficie del loft, por diferencias finitas. */
export function loftNormal(loft: Loft, a: number, s: number): V3 {
  const da = 0.02;
  const ds = (loft.s1 - loft.s0) * 0.006;
  const sLo = Math.max(loft.s0 + 1e-5, s - ds);
  const sHi = Math.min(loft.s1 - 1e-5, s + ds);
  const a0 = loftPoint(loft, a - da, s).p;
  const a1 = loftPoint(loft, a + da, s).p;
  const p0 = loftPoint(loft, a, sLo).p;
  const p1 = loftPoint(loft, a, sHi).p;
  let n = normalize(cross([a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]], [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]));
  const { p, c } = loftPoint(loft, a, s);
  if (n[0] * (p[0] - c[0]) + n[1] * (p[1] - c[1]) + n[2] * (p[2] - c[2]) < 0) n = [-n[0], -n[1], -n[2]];
  return n;
}

/** Estaciones de los anillos: uniformes, con anillos extra en los casquetes para que cierren redondos. */
function ringStations(loft: Loft): number[] {
  const { segS, capStart = 0, capEnd = 0 } = loft.spec;
  const out: number[] = [];
  for (let i = 0; i <= segS; i++) out.push(loft.s0 + ((loft.s1 - loft.s0) * i) / segS);
  for (const f of [0.02, 0.07, 0.16, 0.3, 0.5, 0.75]) {
    if (capStart > 0) out.push(loft.s0 + capStart * f);
    if (capEnd > 0) out.push(loft.s1 - capEnd * f);
  }
  out.sort((x, y) => x - y);
  return out.filter((s, i) => i === 0 || s - out[i - 1]! > 1e-4);
}

/** Da la vuelta a los triángulos si miran hacia dentro (se compara el primero no degenerado con una dirección exterior). */
function orient(positions: Float32Array, indices: Uint32Array, outward: (i: number) => V3): void {
  for (let t = Math.floor(indices.length / 6) * 3; t < indices.length; t += 3) {
    const [i0, i1, i2] = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
    const p = (i: number): V3 => [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!];
    const [a, b, c] = [p(i0), p(i1), p(i2)];
    const n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    if (Math.hypot(n[0], n[1], n[2]) < 1e-9) continue;
    const o = outward(i0);
    if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) flip(indices);
    return;
  }
}

function flip(indices: Uint32Array): void {
  for (let t = 0; t < indices.length; t += 3) {
    const tmp = indices[t + 1]!;
    indices[t + 1] = indices[t + 2]!;
    indices[t + 2] = tmp;
  }
}

export function buildLoftMesh(spec: LoftSpec): MeshData {
  const loft = getLoft(spec.id);
  const stations = ringStations(loft);
  const nA = spec.segA;
  const positions = new Float32Array(stations.length * nA * 3);
  const centers: V3[] = [];
  stations.forEach((s, r) => {
    for (let j = 0; j < nA; j++) {
      const { p, c } = loftPoint(loft, (j / nA) * Math.PI * 2, s);
      positions.set(p, (r * nA + j) * 3);
      if (j === 0) centers.push(c);
    }
  });
  const indices = new Uint32Array((stations.length - 1) * nA * 6);
  let k = 0;
  for (let r = 0; r < stations.length - 1; r++) {
    for (let j = 0; j < nA; j++) {
      const a = r * nA + j;
      const b = r * nA + ((j + 1) % nA);
      const c = a + nA;
      const d = b + nA;
      indices.set([a, b, c, b, d, c], k);
      k += 6;
    }
  }
  orient(positions, indices, (i) => {
    const c = centers[Math.floor(i / nA)]!;
    return [positions[i * 3]! - c[0], positions[i * 3 + 1]! - c[1], positions[i * 3 + 2]! - c[2]];
  });
  return { positions, indices };
}

// ---------- Parches ----------

/** Subida suave 0→1 desde el borde: llega a 1 a una distancia `width` (fracción de la media anchura del parche). */
function rampUp(x: number, width: number | [number, number]): number {
  const w = typeof width === 'number' ? width : x < 0.5 ? width[0] : width[1];
  const t = Math.min(1, (Math.min(x, 1 - x) * 2) / Math.max(0.05, w));
  return t * t * (3 - 2 * t);
}
/** Arco 0-1-0 con el máximo desplazado a `peak`. */
function arch(x: number, peak: number): number {
  const w = peak === 0.5 ? x : Math.pow(x, Math.log(0.5) / Math.log(peak));
  return Math.max(0, Math.sin(Math.PI * w));
}

interface PatchArrays extends MeshData {
  uvs: Float32Array;
  bulge: Float32Array;
  rise: Float32Array;
  tangents: Float32Array;
}

export function buildPatch(spec: PatchSpec): PatchArrays {
  const loft = getLoft(spec.loft);
  const rails = makeCurve(spec.rows);
  const sA = rails.xs[0]!;
  const sB = rails.xs[rails.xs.length - 1]!;
  const [nu, nv] = spec.res ?? [12, 16];
  const count = (nu + 1) * (nv + 1);
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const bulge = new Float32Array(count);
  const rise = new Float32Array(count);
  const emerge = SINK / (spec.thick + SINK);
  const crown = spec.crown ?? 0.4;
  const normals: V3[] = [];
  const ang: number[] = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    const s = sA + (sB - sA) * v;
    sampleCurve(rails, s, ang);
    const a0 = ang[0]! * DEG;
    const a1 = ang[1]! * DEG;
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const a = a0 + (a1 - a0) * u;
      // Meseta que funde con la piel en el borde, con una corona suave en el vientre: músculo en lámina, no almohadilla.
      const top = arch(u, spec.bellyAcross ?? 0.5) * arch(v, spec.belly ?? 0.5);
      const profile = rampUp(u, spec.edge ?? 0.35) * rampUp(v, spec.edgeLong ?? 0.3) * (1 - crown * (1 - top));
      const d = -SINK + (spec.thick + SINK) * profile;
      const { p } = loftPoint(loft, a, s);
      const n = loftNormal(loft, a, s);
      const idx = j * (nu + 1) + i;
      positions.set([p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d], idx * 3);
      uvs.set(spec.fibres === 'across' ? [v, u] : [u, v], idx * 2);
      bulge[idx] = profile;
      rise[idx] = (profile - emerge) / (1 - emerge);
      normals.push(n);
    }
  }
  const indices = new Uint32Array(nu * nv * 6);
  let k = 0;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const c = a + nu + 1;
      const d = c + 1;
      indices.set([a, b, c, b, d, c], k);
      k += 6;
    }
  }
  orient(positions, indices, (i) => normals[i]!);

  // Fibras: dirección por vértice (diferencias a lo largo de la fibra) y coordenada transversal en METROS, para que
  // el grosor de la fibra sea el mismo en un músculo pequeño que en uno grande.
  const across = spec.fibres === 'across';
  const at = (i: number, j: number) => (Math.min(nv, Math.max(0, j)) * (nu + 1) + Math.min(nu, Math.max(0, i))) * 3;
  const dist = (a: number, b: number) => Math.hypot(positions[a]! - positions[b]!, positions[a + 1]! - positions[b + 1]!, positions[a + 2]! - positions[b + 2]!);
  const tangents = new Float32Array(count * 3);
  let span = 0;
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const a = across ? at(i - 1, j) : at(i, j - 1);
      const b = across ? at(i + 1, j) : at(i, j + 1);
      const t = normalize([positions[b]! - positions[a]!, positions[b + 1]! - positions[a + 1]!, positions[b + 2]! - positions[a + 2]!]);
      tangents.set(t, at(i, j));
      // Longitud media de las líneas que cruzan las fibras.
      if (across ? j < nv : i < nu) span += dist(at(i, j), across ? at(i, j + 1) : at(i + 1, j));
    }
  }
  span /= across ? nu + 1 : nv + 1;
  for (let k = 0; k < count; k++) uvs[k * 2] = uvs[k * 2]! * span;
  return { positions, indices, uvs, bulge, rise, tangents };
}

// ---------- Montaje ----------

function mirrored<T extends MeshData>(mesh: T): T {
  const positions = new Float32Array(mesh.positions);
  for (let i = 0; i < positions.length; i += 3) positions[i] = -positions[i]!;
  const indices = new Uint32Array(mesh.indices);
  flip(indices);
  return { ...mesh, positions, indices };
}

function merge(meshes: MeshData[]): MeshData {
  const positions = new Float32Array(meshes.reduce((n, m) => n + m.positions.length, 0));
  const indices = new Uint32Array(meshes.reduce((n, m) => n + m.indices.length, 0));
  let vo = 0;
  let io = 0;
  for (const m of meshes) {
    positions.set(m.positions, vo * 3);
    for (let i = 0; i < m.indices.length; i++) indices[io + i] = m.indices[i]! + vo;
    vo += m.positions.length / 3;
    io += m.indices.length;
  }
  return { positions, indices };
}

/** La base (piel): todos los lofts y los relieves no seleccionables, en una sola malla. */
export function buildBase(): MeshData {
  const meshes: MeshData[] = [];
  for (const spec of LOFTS) {
    const m = buildLoftMesh(spec);
    meshes.push(m);
    if (spec.mirror) meshes.push(mirrored(m));
  }
  for (const spec of PATCHES) {
    if (spec.muscle) continue;
    const m = buildPatch(spec);
    meshes.push(m, mirrored(m));
  }
  return merge(meshes);
}

/** Una malla por pieza muscular y lado. */
export function buildMuscleParts(): MusclePart[] {
  const parts: MusclePart[] = [];
  for (const spec of PATCHES) {
    if (!spec.muscle) continue;
    const m = buildPatch(spec);
    parts.push({ ...m, id: `${spec.id} (izq.)`, muscle: spec.muscle, side: 'izq' });
    const tangents = new Float32Array(m.tangents);
    for (let i = 0; i < tangents.length; i += 3) tangents[i] = -tangents[i]!;
    parts.push({ ...mirrored(m), tangents, id: `${spec.id} (der.)`, muscle: spec.muscle, side: 'der' });
  }
  return parts;
}

export function triangleCount(meshes: MeshData[]): number {
  return meshes.reduce((n, m) => n + m.indices.length / 3, 0);
}
