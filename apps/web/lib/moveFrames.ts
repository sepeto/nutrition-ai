// Geometría de las animaciones de movimientos («Cómo se hace»): un esqueleto articulado visto de lado y, por cada
// movimiento, una función que da la postura en cada instante del ciclo. Las posturas se resuelven con cinemática
// inversa de dos huesos (manos y pies apoyados no resbalan) y se convierten en ángulos por articulación, que
// `MoveAnimation.tsx` pinta como fotogramas clave de CSS. Sin React ni DOM, con tests. Aquí no hay kcal ni músculos.
import type { MoveAnimationId } from '@nutrition/shared';

export type P = readonly [number, number];

/** Lienzo de todas las animaciones y altura del suelo. */
export const STAGE = { width: 240, height: 180, floor: 160 };

/** Longitud de cada hueso, en unidades del lienzo. */
export const BONES = { lowTorso: 22, upTorso: 24, neck: 17, upperArm: 25, forearm: 23, thigh: 37, shin: 36, foot: 9 };

export interface Limb { elbow: P; hand: P; knee: P; ankle: P; toe: P }
/** Postura: posición de cada articulación. `near` es el lado que mira al espectador; `far`, el de detrás. */
export interface Pose { hip: P; waist: P; shoulder: P; head: P; near: Limb; far: Limb }

export interface LimbAngles { upperArm: number; forearm: number; thigh: number; shin: number; foot: number }
/** Fotograma: dónde está la cadera y el ángulo ABSOLUTO (grados) de cada hueso; 0 = apunta hacia abajo. */
export interface Frame { root: P; lowTorso: number; upTorso: number; neck: number; near: LimbAngles; far: LimbAngles }

export type Prop = 'floor' | 'mat' | 'bar' | 'bench' | 'dumbbell' | 'gloves';

export interface Move {
  /** Nombre del gesto, para la etiqueta accesible. */
  title: string;
  /** Segundos que dura un ciclo. */
  seconds: number;
  /** 2-3 indicaciones de técnica, cortas. */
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
}

// ── Utilidades de geometría ──────────────────────────────────────────────────

const RAD = Math.PI / 180;
const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1]];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: P, b: P, t: number): P => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
export const dist = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Punto a `len` de `from` en la dirección `deg` (0 = derecha, 90 = abajo, −90 = arriba). */
const polar = (from: P, deg: number, len: number): P => [from[0] + Math.cos(deg * RAD) * len, from[1] + Math.sin(deg * RAD) * len];
/** Ida y vuelta suave: 0 → 1 → 0 a lo largo del ciclo. */
const wave = (p: number) => (1 - Math.cos(2 * Math.PI * p)) / 2;
/** Tramo suave: 0 antes de `a`, 1 después de `b`. */
const ramp = (p: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (p - a) / (b - a))); return t * t * (3 - 2 * t); };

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

const B = BONES;
const arm = (shoulder: P, hand: P, prefer: P) => { const r = ik(shoulder, hand, B.upperArm, B.forearm, prefer); return { elbow: r.mid, hand: r.end }; };
const leg = (hip: P, ankle: P, prefer: P, footDeg: number) => { const r = ik(hip, ankle, B.thigh, B.shin, prefer); return { knee: r.mid, ankle: r.end, toe: polar(r.end, footDeg, B.foot) }; };
/** Tronco recto desde la cadera: `lean` grados hacia delante (0 = vertical). */
const spine = (hip: P, lean: number, headLean = lean) => {
  const waist = polar(hip, -90 + lean, B.lowTorso);
  const shoulder = polar(waist, -90 + lean, B.upTorso);
  return { hip, waist, shoulder, head: polar(shoulder, -90 + headLean, B.neck) };
};

const FLOOR = STAGE.floor;
/** Altura del tobillo con el pie plano en el suelo. */
const ANKLE_Y = FLOOR - 5;

// ── Movimientos ──────────────────────────────────────────────────────────────

/** Cuerpo en tabla entre los tobillos y los hombros (flexión y plancha): rodilla, cadera y cintura sobre la línea. */
function board(ankle: P, shoulder: P, sag = 0) {
  const total = B.shin + B.thigh + B.lowTorso + B.upTorso;
  const at = (len: number): P => add(mix(ankle, shoulder, len / total), [0, -sag * Math.sin((Math.PI * len) / total)]);
  const hip = at(B.shin + B.thigh);
  const knee = ik(hip, ankle, B.thigh, B.shin, [0, 1]).mid;
  const waist = ik(hip, shoulder, B.lowTorso, B.upTorso, [0, -1]).mid;
  return { hip, knee, waist };
}

function pushup(p: number): Pose {
  const t = wave(p);
  const ankle: P = [50, FLOOR - 11];
  const sy = lerp(FLOOR - 50, FLOOR - 21, t);
  const span = B.shin + B.thigh + B.lowTorso + B.upTorso - 0.5;
  const shoulder: P = [ankle[0] + Math.sqrt(span * span - (ankle[1] - sy) ** 2), sy];
  const { hip, knee, waist } = board(ankle, shoulder);
  const dir = Math.atan2(shoulder[1] - ankle[1], shoulder[0] - ankle[0]) / RAD;
  const head = polar(shoulder, dir - 14, B.neck);
  const hand: P = [159, FLOOR - 4.5];
  const limb = (dx: number): Limb => ({ ...arm(shoulder, add(hand, [dx, 0]), [-1, -1]), knee, ankle, toe: polar(ankle, 100, B.foot) });
  return { hip, waist, shoulder, head, near: limb(0), far: limb(7) };
}

function plank(p: number): Pose {
  const t = wave(p);
  const ankle: P = [46, FLOOR - 11];
  const shoulder: P = [163.5, FLOOR - 4.5 - B.upperArm];
  const { hip, knee, waist } = board(ankle, shoulder, 1.6 * t);
  const dir = Math.atan2(shoulder[1] - ankle[1], shoulder[0] - ankle[0]) / RAD;
  const head = polar(shoulder, dir - 10, B.neck);
  const limb = (dx: number): Limb => {
    const elbow: P = [shoulder[0] + dx, shoulder[1] + Math.sqrt(B.upperArm ** 2 - dx ** 2)];
    return { elbow, hand: [elbow[0] + B.forearm, elbow[1]], knee, ankle, toe: polar(ankle, 100, B.foot) };
  };
  return { hip, waist, shoulder, head, near: limb(0), far: limb(6) };
}

function squat(p: number): Pose {
  const t = wave(p);
  const ankle: P = [124, ANKLE_Y];
  const hip: P = [lerp(121, 96, t), lerp(ANKLE_Y - 71.5, ANKLE_Y - 30, t)];
  const body = spine(hip, lerp(3, 36, t), lerp(3, 14, t));
  const hand = polar(body.shoulder, lerp(86, 4, t), 46);
  const limb = (dx: number): Limb => ({ ...arm(body.shoulder, add(hand, [dx, 0]), [-0.3, 1]), ...leg(hip, add(ankle, [dx, 0]), [1, 0], 8) });
  return { ...body, near: limb(0), far: limb(5) };
}

function lunge(p: number): Pose {
  const t = wave(p);
  const hip: P = [116, lerp(ANKLE_Y - 66, ANKLE_Y - 37, t)];
  const body = spine(hip, 3);
  const hands = (dx: number) => arm(body.shoulder, add(hip, [7 + dx, -6]), [-1, 0.2]);
  // Pierna de delante con el pie plano; la de atrás, apoyada en la punta.
  const front = leg(hip, [143, ANKLE_Y], [1, -0.2], 8);
  const back = leg(hip, [86, FLOOR - 11], [1, 0.6], 95);
  return { ...body, near: { ...hands(0), ...front }, far: { ...hands(4), ...back } };
}

export const BAR: P = [124, 20];

function pullup(p: number): Pose {
  const t = wave(p);
  const shoulder: P = [lerp(121, 111, t), lerp(BAR[1] + 47, BAR[1] + 15, t)];
  const waist = polar(shoulder, 90 - 9 * t, B.upTorso);
  const hip = polar(waist, 90 - 13 * t, B.lowTorso);
  const head = polar(shoulder, -90 + 6 - 10 * t, B.neck);
  const limb = (dx: number): Limb => {
    const knee = polar(hip, 72 - dx, B.thigh);
    const ankle = polar(knee, 160, B.shin);
    return { ...arm(shoulder, add(BAR, [dx * 0.5, 0]), [0.5, 1]), knee, ankle, toe: polar(ankle, 150, B.foot) };
  };
  return { hip, waist, shoulder, head, near: limb(0), far: limb(6) };
}

/** Sentado en un banco (press de hombros): cadera, muslos horizontales y pies en el suelo. */
export const SEAT_HIP: P = [96, FLOOR - 42];

function press(p: number): Pose {
  const t = wave(p);
  const body = spine(SEAT_HIP, 1);
  const down = add(body.shoulder, [11, -1]);
  const up = add(body.shoulder, [4, -(B.upperArm + B.forearm) + 0.6]);
  const limb = (dx: number): Limb => ({ ...arm(body.shoulder, add(mix(down, up, t), [dx, 0]), [1, 1]), ...leg(SEAT_HIP, [134 + dx, ANKLE_Y], [0.3, -1], 8) });
  return { ...body, near: limb(0), far: limb(5) };
}

function curl(p: number): Pose {
  const t = wave(p);
  const ankle: P = [116, ANKLE_Y];
  const hip: P = [115, ANKLE_Y - 72.5];
  const body = spine(hip, 2);
  const limb = (dx: number): Limb => {
    const elbow = polar(body.shoulder, 93, B.upperArm);
    return { elbow, hand: polar(elbow, lerp(84, -62, t), B.forearm), ...leg(hip, add(ankle, [dx, 0]), [1, 0], 8) };
  };
  return { ...body, near: limb(0), far: limb(5) };
}

function row(p: number): Pose {
  const t = wave(p);
  const hip: P = [92, ANKLE_Y - 62];
  const body = spine(hip, 62, 70);
  const hang = add(body.shoulder, [1, B.upperArm + B.forearm - 0.8]);
  const pulled = add(body.shoulder, [-17, 13]);
  const legs = (dx: number) => leg(hip, [108 + dx, ANKLE_Y], [1, 0], 8);
  const farLeg = legs(6);
  return {
    ...body,
    near: { ...arm(body.shoulder, mix(hang, pulled, t), [-1, -0.6]), ...legs(0) },
    // La mano libre se apoya en el muslo de delante.
    far: { ...arm(body.shoulder, add(farLeg.knee, [-3, -9]), [-1, 0.2]), ...farLeg },
  };
}

/** Altura del eje del cuerpo cuando se está tumbado en la esterilla. */
const LYING_Y = FLOOR - 11;

function bridge(p: number): Pose {
  const t = wave(p);
  const shoulder: P = [72, LYING_Y];
  const up = 27 * t;
  const waist = polar(shoulder, -up * 0.85, B.upTorso);
  const hip = polar(waist, -up, B.lowTorso);
  const head = polar(shoulder, 180, B.neck);
  const limb = (dx: number): Limb => {
    const elbow = polar(shoulder, 15, B.upperArm);
    return { elbow, hand: [elbow[0] + B.forearm, elbow[1]], ...leg(hip, [160 + dx, ANKLE_Y], [0, -1], 6) };
  };
  return { hip, waist, shoulder, head, near: limb(0), far: limb(5) };
}

function crunch(p: number): Pose {
  const t = wave(p);
  const hip: P = [120, LYING_Y];
  const waist = polar(hip, 180, B.lowTorso);
  const lift = 36 * t;
  const shoulder = polar(waist, 180 + lift, B.upTorso);
  const head = polar(shoulder, 180 + lift * 1.3, B.neck);
  const limb = (dx: number): Limb => {
    const reach = -8 - lift * 0.7;
    const elbow = polar(shoulder, reach, B.upperArm);
    return { elbow, hand: polar(elbow, reach + 4, B.forearm), ...leg(hip, [170 + dx, ANKLE_Y], [0, -1], 6) };
  };
  return { hip, waist, shoulder, head, near: limb(0), far: limb(5) };
}

function boxing(p: number): Pose {
  // Ciclo: jab con el brazo de delante (el de detrás en el dibujo) y cross con el de atrás, girando la cadera.
  const jab = ramp(p, 0.04, 0.18) - ramp(p, 0.2, 0.38);
  const cross = ramp(p, 0.5, 0.66) - ramp(p, 0.68, 0.9);
  const bounce = Math.sin(4 * Math.PI * p) * 1.2;
  const hip: P = [112 + 5 * cross, ANKLE_Y - 64 + bounce];
  const body = spine(hip, 8 + 7 * cross + 2 * jab, 6);
  const guardLead = add(body.shoulder, [21, -11]);
  const guardRear = add(body.shoulder, [13, -7]);
  const lead = mix(guardLead, add(body.shoulder, [47, -7]), jab);
  const rear = mix(guardRear, add(body.shoulder, [47, -5]), cross);
  const frontLeg = leg(hip, [134, ANKLE_Y], [1, 0], 8);
  // Al lanzar el cross el talón de atrás se levanta y gira.
  const backLeg = leg(hip, [92, ANKLE_Y - 2 - 5 * cross], [1, 0.4], 8 + 60 * cross);
  return { ...body, near: { ...arm(body.shoulder, rear, [-0.2, 1]), ...backLeg }, far: { ...arm(body.shoulder, lead, [0, 1]), ...frontLeg } };
}

export const MOVES: Record<MoveAnimationId, Move> = {
  pushup: {
    title: 'Flexión', seconds: 2.6, pose: pushup, still: [0, 0.5], stillLabels: ['Arriba', 'Abajo'], props: ['floor'], planted: ['near.hand', 'far.hand', 'near.ankle'],
    cues: ['Cuerpo en línea de la cabeza a los talones, sin hundir la cadera.', 'Codos a unos 45° del tronco, no abiertos en cruz.', 'Baja hasta casi tocar el suelo con el pecho y empuja.'],
  },
  squat: {
    title: 'Sentadilla', seconds: 3, pose: squat, still: [0, 0.5], stillLabels: ['De pie', 'Abajo'], props: ['floor'], planted: ['near.ankle', 'far.ankle'],
    cues: ['Lleva la cadera atrás y abajo, como al sentarte.', 'Talones pegados al suelo y rodillas en la línea de los pies.', 'Espalda recta: el pecho mira al frente.'],
  },
  plank: {
    title: 'Plancha', seconds: 4, pose: plank, still: [0, 0.5], stillLabels: ['Suelta el aire', 'Coge aire'], props: ['mat'], planted: ['near.hand', 'near.ankle'],
    cues: ['Codos justo debajo de los hombros.', 'Aprieta abdomen y glúteos: la cadera ni sube ni se hunde.', 'Respira con calma; no aguantes el aire.'],
  },
  lunge: {
    title: 'Zancada', seconds: 3, pose: lunge, still: [0, 0.5], stillLabels: ['Arriba', 'Abajo'], props: ['floor'], planted: ['near.ankle', 'far.ankle'],
    cues: ['Paso largo: baja recto hasta que la rodilla de atrás casi toque el suelo.', 'La rodilla de delante no se va hacia dentro.', 'Tronco erguido; empuja con el talón de delante.'],
  },
  pullup: {
    title: 'Dominada', seconds: 3, pose: pullup, still: [0, 0.5], stillLabels: ['Colgado', 'Arriba'], props: ['bar'], planted: ['near.hand', 'far.hand'],
    cues: ['Empieza colgado con los brazos estirados.', 'Lleva los codos hacia las costillas hasta pasar la barbilla de la barra.', 'Baja despacio, sin dejarte caer ni balancearte.'],
  },
  press: {
    title: 'Press de hombros', seconds: 2.8, pose: press, still: [0, 0.5], stillLabels: ['Abajo', 'Arriba'], props: ['floor', 'bench', 'dumbbell'], planted: ['near.ankle', 'far.ankle'],
    cues: ['Mancuernas a la altura de las orejas, antebrazos verticales.', 'Empuja hacia arriba sin arquear la zona lumbar.', 'Baja controlando hasta la altura de los hombros.'],
  },
  curl: {
    title: 'Curl de bíceps', seconds: 2.6, pose: curl, still: [0, 0.5], stillLabels: ['Abajo', 'Arriba'], props: ['floor', 'dumbbell'], planted: ['near.ankle', 'far.ankle'],
    cues: ['Codos pegados al costado: solo se mueve el antebrazo.', 'Sube sin balancear el cuerpo.', 'Baja despacio hasta estirar casi del todo.'],
  },
  row: {
    title: 'Remo con mancuerna', seconds: 2.6, pose: row, still: [0, 0.5], stillLabels: ['Abajo', 'Arriba'], props: ['floor', 'dumbbell'], planted: ['near.ankle', 'far.ankle'],
    cues: ['Espalda plana e inclinada, la mano libre apoyada.', 'Lleva el codo hacia atrás, pegado al cuerpo, hasta la cadera.', 'No gires el tronco al subir la mancuerna.'],
  },
  bridge: {
    title: 'Puente de glúteo', seconds: 3.2, pose: bridge, still: [0, 0.5], stillLabels: ['Abajo', 'Arriba'], props: ['mat'], planted: ['near.ankle', 'far.ankle', 'near.hand'],
    cues: ['Pies apoyados cerca de los glúteos.', 'Sube la cadera apretando los glúteos hasta alinear rodillas, cadera y hombros.', 'Arriba, un segundo de pausa; no arquees la zona lumbar.'],
  },
  crunch: {
    title: 'Abdominal', seconds: 2.8, pose: crunch, still: [0, 0.5], stillLabels: ['Tumbado', 'Arriba'], props: ['mat'], planted: ['near.ankle', 'far.ankle'],
    cues: ['Despega solo los hombros: la zona lumbar sigue en el suelo.', 'Mirada arriba, sin tirar del cuello.', 'Suelta el aire al subir y baja despacio.'],
  },
  boxing: {
    title: 'Jab y cross', seconds: 2, pose: boxing, still: [0.19, 0.67], stillLabels: ['Jab', 'Cross'], props: ['floor', 'gloves'], planted: ['far.ankle'],
    cues: ['Guardia alta: puños junto a la barbilla, codos cerrados.', 'El jab sale recto y vuelve a la guardia.', 'El cross nace del giro de la cadera y del pie de atrás.'],
  },
};

// ── De posturas a fotogramas ─────────────────────────────────────────────────

/** Ángulo de un hueso que va de `a` a `b`: 0 = hacia abajo, positivo = giro horario en pantalla. */
const boneAngle = (a: P, b: P) => Math.atan2(-(b[0] - a[0]), b[1] - a[1]) / RAD;

export function toFrame(pose: Pose): Frame {
  const limb = (l: Limb): LimbAngles => ({
    upperArm: boneAngle(pose.shoulder, l.elbow), forearm: boneAngle(l.elbow, l.hand),
    thigh: boneAngle(pose.hip, l.knee), shin: boneAngle(l.knee, l.ankle), foot: boneAngle(l.ankle, l.toe),
  });
  return {
    root: pose.hip, lowTorso: boneAngle(pose.hip, pose.waist), upTorso: boneAngle(pose.waist, pose.shoulder), neck: boneAngle(pose.shoulder, pose.head),
    near: limb(pose.near), far: limb(pose.far),
  };
}

/** Quita los saltos de 360° entre fotogramas seguidos para que ningún hueso dé una vuelta entera al interpolar. */
function unwrap(values: number[]): number[] {
  const out = [values[0]!];
  for (let i = 1; i < values.length; i++) {
    let v = values[i]!;
    const prev = out[i - 1]!;
    while (v - prev > 180) v -= 360;
    while (v - prev < -180) v += 360;
    out.push(v);
  }
  return out;
}

/** Número de tramos en que se muestrea un ciclo. */
export const SAMPLES = 24;

/** Fotogramas de un ciclo completo (`SAMPLES` + 1: el último repite el primero), con los ángulos ya continuos. */
export function sampleFrames(move: Move, samples = SAMPLES): Frame[] {
  const frames = Array.from({ length: samples + 1 }, (_, i) => toFrame(move.pose(i === samples ? 0 : i / samples)));
  const fix = (get: (f: Frame) => number, set: (f: Frame, v: number) => void) => {
    const values = unwrap(frames.map(get));
    frames.forEach((f, i) => set(f, values[i]!));
  };
  fix((f) => f.lowTorso, (f, v) => { f.lowTorso = v; });
  fix((f) => f.upTorso, (f, v) => { f.upTorso = v; });
  fix((f) => f.neck, (f, v) => { f.neck = v; });
  for (const side of ['near', 'far'] as const) {
    for (const bone of ['upperArm', 'forearm', 'thigh', 'shin', 'foot'] as const) fix((f) => f[side][bone], (f, v) => { f[side][bone] = v; });
  }
  return frames;
}
