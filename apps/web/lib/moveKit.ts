// Piezas comunes de las animaciones de movimientos («Cómo se hace»): el esqueleto articulado visto de lado, sus tipos
// y la geometría con la que cada movimiento (moveFrames.ts, movesStrength.ts, movesMobility.ts) da su postura. Las posturas se resuelven con cinemática
// inversa de dos huesos (manos y pies apoyados no resbalan) y se convierten en ángulos por articulación, que
// `MoveAnimation.tsx` pinta como fotogramas clave de CSS. Sin React ni DOM, con tests. Aquí no hay kcal ni músculos.

export type P = readonly [number, number];

/**
 * Lienzo de todas las animaciones y altura del suelo. `top` es hasta dónde puede subir una figura (de pie con los
 * brazos arriba o colgada de una barra no cabe en 160 de alto) y `maxWidth` el encuadre más ancho admitido.
 */
export const STAGE = { width: 240, height: 180, floor: 160, top: -48, maxWidth: 296 };

/** Longitud de cada hueso, en unidades del lienzo. */
export const BONES = { lowTorso: 22, upTorso: 24, neck: 17, upperArm: 25, forearm: 23, thigh: 37, shin: 36, foot: 9 };

export interface Limb { elbow: P; hand: P; knee: P; ankle: P; toe: P }
/** Postura: posición de cada articulación. `near` es el lado que mira al espectador; `far`, el de detrás. */
export interface Pose { hip: P; waist: P; shoulder: P; head: P; near: Limb; far: Limb }

export interface LimbAngles { upperArm: number; forearm: number; thigh: number; shin: number; foot: number }
/** Fotograma: dónde está la cadera y el ángulo ABSOLUTO (grados) de cada hueso; 0 = apunta hacia abajo. */
export interface Frame { root: P; lowTorso: number; upTorso: number; neck: number; near: LimbAngles; far: LimbAngles }

export type Prop = 'floor' | 'mat' | 'bench' | 'dumbbell' | 'gloves' | 'plate' | 'bar' | 'rope';

export interface Move {
  /** Nombre del gesto, para la etiqueta accesible. */
  title: string;
  /** Segundos que dura un ciclo. */
  seconds: number;
  /** 2-3 indicaciones de técnica, cortas. Vacío en los movimientos cuyo ejercicio ya trae sus pasos (`howTo`). */
  cues: string[];
  props: Prop[];
  /** Postura en el instante `p` del ciclo (0 ≤ p < 1). */
  pose: (p: number) => Pose;
  /** Dos instantes que resumen el gesto (inicio y final), para quien pide menos movimiento. */
  still: [number, number];
  /** Nombre de cada una de esas dos posiciones. */
  stillLabels: [string, string];
  /** Puntos que no deben moverse en todo el ciclo (pies o manos apoyados); lo comprueba el test. */
  planted: ('near.hand' | 'far.hand' | 'near.ankle' | 'far.ankle')[];
  /** Banco distinto del de sentarse: de dónde a dónde va el tablero (misma altura). */
  bench?: { x0: number; x1: number };
  /** Puntos del atrezo (barra, comba) que el encuadre también debe contener. */
  extra?: P[];
  /** Atrezo fijo propio del movimiento: tramos rectos [x1, y1, x2, y2, grosor] (pared, poste, respaldo, cajón). */
  lines?: (readonly [number, number, number, number, number?])[];
  /** Atrezo fijo redondo: [x, y, radio] (balón, rueda). */
  dots?: (readonly [number, number, number])[];
}

// ── Utilidades de geometría ──────────────────────────────────────────────────

export const RAD = Math.PI / 180;
export const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1]];
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix = (a: P, b: P, t: number): P => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
export const dist = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Punto a `len` de `from` en la dirección `deg` (0 = derecha, 90 = abajo, −90 = arriba). */
export const polar = (from: P, deg: number, len: number): P => [from[0] + Math.cos(deg * RAD) * len, from[1] + Math.sin(deg * RAD) * len];
/** Ida y vuelta suave: 0 → 1 → 0 a lo largo del ciclo. */
export const wave = (p: number) => (1 - Math.cos(2 * Math.PI * p)) / 2;
/** Tramo suave: 0 antes de `a`, 1 después de `b`. */
export const ramp = (p: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (p - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Cinemática inversa de dos huesos: la articulación intermedia entre `a` y `b` con huesos `l1` y `l2`, doblada hacia
 * `prefer`. Si `b` queda fuera de alcance, el miembro se estira hacia él y `end` es hasta donde llega.
 */
export function ik(a: P, b: P, l1: number, l2: number, prefer: P): { mid: P; end: P } {
  const d = Math.max(1e-6, dist(a, b));
  const ux = (b[0] - a[0]) / d;
  const uy = (b[1] - a[1]) / d;
  if (d >= l1 + l2 - 1e-6) return { mid: [a[0] + ux * l1, a[1] + uy * l1], end: [a[0] + ux * (l1 + l2), a[1] + uy * (l1 + l2)] };
  const reach = Math.max(d, Math.abs(l1 - l2) + 1e-6);
  const along = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const side = (-uy * prefer[0] + ux * prefer[1]) >= 0 ? 1 : -1;
  return { mid: [a[0] + ux * along - uy * off * side, a[1] + uy * along + ux * off * side], end: b };
}

export const B = BONES;
export const arm = (shoulder: P, hand: P, prefer: P) => { const r = ik(shoulder, hand, B.upperArm, B.forearm, prefer); return { elbow: r.mid, hand: r.end }; };
export const leg = (hip: P, ankle: P, prefer: P, footDeg: number) => { const r = ik(hip, ankle, B.thigh, B.shin, prefer); return { knee: r.mid, ankle: r.end, toe: polar(r.end, footDeg, B.foot) }; };
/** Tronco recto desde la cadera: `lean` grados hacia delante (0 = vertical). */
export const spine = (hip: P, lean: number, headLean = lean) => {
  const waist = polar(hip, -90 + lean, B.lowTorso);
  const shoulder = polar(waist, -90 + lean, B.upTorso);
  return { hip, waist, shoulder, head: polar(shoulder, -90 + headLean, B.neck) };
};

export const FLOOR = STAGE.floor;
/** Altura del tobillo con el pie plano en el suelo. */
export const ANKLE_Y = FLOOR - 5;

/**
 * Cuerpo en tabla entre los tobillos y los hombros (flexión y plancha): rodilla, cadera y cintura van EXACTAMENTE sobre
 * la recta (cadera y rodilla a 180° todo el ciclo), sin cinemática inversa, que con un milímetro de holgura doblaba la
 * rodilla y la cintura. `sag` hunde un poco el centro (la respiración de la plancha).
 */
export const BOARD = B.shin + B.thigh + B.lowTorso + B.upTorso;
export function board(ankle: P, shoulder: P, sag = 0) {
  const at = (len: number): P => add(mix(ankle, shoulder, len / BOARD), [0, sag * Math.sin((Math.PI * len) / BOARD)]);
  return { knee: at(B.shin), hip: at(B.shin + B.thigh), waist: at(B.shin + B.thigh + B.lowTorso) };
}

/** Sentado en un banco (press de hombros): cadera, muslos horizontales y pies en el suelo. */
export const SEAT_HIP: P = [96, FLOOR - 42];
/** Altura del tablero de cualquier banco (el de sentarse, el de la sentadilla búlgara y el largo del press de banca). */
export const BENCH_TOP = SEAT_HIP[1] + 11;
/** Barra de dominadas: dónde se agarran las manos. */
export const PULL_BAR: P = [120, -22];
