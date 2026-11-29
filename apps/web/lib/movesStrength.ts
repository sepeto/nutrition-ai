// Movimientos de los ejercicios de FUERZA que no estaban entre los primeros (moveFrames.ts): de pie con los brazos,
// bisagra de cadera, banco y máquinas, suelo (boca arriba, boca abajo, de lado, a cuatro apoyos), colgado y cuello.
// Cada uno da su postura con las piezas de moveKit.ts. No llevan indicaciones propias: el ejercicio ya trae sus pasos
// (`howTo`). Lo que de perfil no se vería (abrir los brazos o las piernas hacia los lados) se dibuja DE FRENTE: `near`
// es entonces el lado derecho del dibujo y `far` el izquierdo.
import { ANKLE_Y, B, BENCH_TOP, BOARD, FLOOR, PULL_BAR, RAD, SEAT_HIP, add, arm, board, ik, leg, lerp, mix, polar, ramp, spine, wave, type Limb, type Move, type P, type Pose, type Prop } from './moveKit';

export type Body = ReturnType<typeof spine>;
type Arm = Pick<Limb, 'elbow' | 'hand'>;
type Leg = Pick<Limb, 'knee' | 'ankle' | 'toe'>;

/** Brazo estirado del todo (con una pizca de holgura) y pierna estirada del todo. */
export const REACH = B.upperArm + B.forearm - 0.4;
export const LEG = B.thigh + B.shin;
const TORSO = B.lowTorso + B.upTorso;

/** Ficha de un movimiento sin indicaciones propias. Los dos instantes que lo resumen son, salvo aviso, 0 y la mitad. */
export const mv = (title: string, seconds: number, pose: (p: number) => Pose, stillLabels: [string, string], props: Prop[] = ['floor'], more: Partial<Move> = {}): Move =>
  ({ title, seconds, pose, still: [0, 0.5], stillLabels, props, planted: [], cues: [], ...more });

/** Sube, aguanta y baja: para lo que se mantiene un momento (estiramientos, isométricos). */
export const hold = (p: number) => ramp(p, 0.05, 0.35) - ramp(p, 0.65, 0.95);

/** Los dos lados con la misma postura; el de detrás, un poco desplazado para que se vea. */
export const pair = (limb: (dx: number) => Limb, dx = 5) => ({ near: limb(0), far: limb(dx) });
/** Brazo y pierna dados por ángulos (0 = derecha, 90 = abajo). */
export const armDeg = (shoulder: P, upper: number, fore: number): Arm => { const elbow = polar(shoulder, upper, B.upperArm); return { elbow, hand: polar(elbow, fore, B.forearm) }; };
export const legDeg = (hip: P, thigh: number, shin = thigh, foot = shin - 82): Leg => { const knee = polar(hip, thigh, B.thigh); const ankle = polar(knee, shin, B.shin); return { knee, ankle, toe: polar(ankle, foot, B.foot) }; };
/** Brazo colgando, suelto. */
export const hang = (s: Body, dx = 0): Arm => arm(s.shoulder, add(s.shoulder, [2 + dx * 0.6, REACH]), [-1, 0]);

// ── De pie ───────────────────────────────────────────────────────────────────

/** Cadera de una persona de pie y derecha. */
export const STAND: P = [116, ANKLE_Y - LEG + 0.3];
export const standLeg = (hip: P, dx = 0, x = 116): Leg => leg(hip, [x + dx, ANKLE_Y], [1, 0], 8);

/** De pie y quieto de piernas: solo se mueven los brazos. `hand` da la mano respecto al hombro. */
export function standArms(hand: (t: number) => P, prefer: P = [-0.3, 1], lean: (t: number) => number = () => 2, time: (p: number) => number = wave) {
  return (p: number): Pose => {
    const t = time(p);
    const body = spine(STAND, lean(t));
    return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, add(add(body.shoulder, hand(t)), [dx * 0.6, 0]), prefer), ...standLeg(STAND, dx) })) };
  };
}
/** De pie con el codo quieto: solo gira el antebrazo, de `from` a `to`. */
export function standElbow(upper: number, from: number, to: number, lean = 2, time: (p: number) => number = wave) {
  return (p: number): Pose => {
    const body = spine(STAND, lean);
    return { ...body, ...pair((dx) => ({ ...armDeg(body.shoulder, upper + dx * 0.5, lerp(from, to, time(p))), ...standLeg(STAND, dx) })) };
  };
}
/** De pie con el brazo casi estirado barriendo un arco (`from` → `to`), con el codo un poco doblado. */
function standElbowless(from: number, to: number, lean = 2) {
  return (p: number): Pose => {
    const body = spine(STAND, lean);
    const a = lerp(from, to, wave(p));
    return { ...body, ...pair((dx) => ({ ...armDeg(body.shoulder, a + dx * 0.5, a - 22), ...standLeg(STAND, dx) })) };
  };
}
const swing = (from: number, to: number) => (t: number) => polar([0, 0], lerp(from, to, t), REACH);

/** De pie moviendo solo el cuello; `touch` es dónde apoya la mano respecto a la cabeza (isométricos), o nada. */
export function standNeck(headLean: (t: number) => number, touch: P | null = null, time: (p: number) => number = wave) {
  return (p: number): Pose => {
    const body = spine(STAND, 1, headLean(time(p)));
    return { ...body, ...pair((dx) => ({ ...(touch ? arm(body.shoulder, add(body.head, touch), [touch[0] < 0 ? -1 : 1, 0.4]) : hang(body, dx)), ...standLeg(STAND, dx) })) };
  };
}

/** Bisagra de cadera: la cadera va atrás y el tronco se inclina con la espalda recta. */
function hinge(t: number, o: { lean: number; back: number; drop: number }) {
  const hip: P = [118 - o.back * t, STAND[1] + o.drop * t];
  return { hip, body: spine(hip, lerp(2, o.lean, t), lerp(2, o.lean * 0.78, t)), legs: (dx: number) => leg(hip, [118 + dx, ANKLE_Y], [1, 0], 8) };
}
const hinged = (o: { lean: number; back: number; drop: number }, hands: (s: Body, dx: number) => Arm = hang) => (p: number): Pose => {
  const h = hinge(wave(p), o);
  return { ...h.body, ...pair((dx) => ({ ...hands(h.body, dx), ...h.legs(dx) })) };
};
const DEADLIFT = { lean: 78, back: 24, drop: 18 };
const RDL = { lean: 66, back: 18, drop: 4 };
const handsAtHead = (s: Body): Arm => arm(s.shoulder, add(s.head, [3, -2]), [1, -0.2]);

function singleRdl(p: number): Pose {
  const t = wave(p);
  const h = hinge(t, { lean: 70, back: 10, drop: 2 });
  const back = 90 + 74 * t;
  return { ...h.body, near: { ...hang(h.body), ...h.legs(0) }, far: { ...hang(h.body, 5), ...legDeg(h.hip, back, back, back - 82) } };
}

/** Inclinado y quieto, moviendo solo los brazos (remos, pájaros, patada de tríceps). */
function bent(lean: number, arms: (s: Body, t: number, dx: number) => Arm) {
  return (p: number): Pose => {
    const h = hinge(1, { lean, back: 16, drop: 8 });
    return { ...h.body, ...pair((dx) => ({ ...arms(h.body, wave(p), dx), ...h.legs(dx) })) };
  };
}
const bentRow = bent(58, (s, t) => arm(s.shoulder, mix(add(s.shoulder, [0, REACH]), add(mix(s.hip, s.waist, 0.5), [8, 10]), t), [-1, -1]));
const bentFly = bent(64, (s, t, dx) => armDeg(s.shoulder, lerp(90, 14, t) - dx, lerp(88, 2, t)));
const kickback = bent(60, (s, t, dx) => armDeg(s.shoulder, 168 + dx, lerp(82, 172, t)));

function calfRaise(arms: (s: Body, dx: number) => Arm, oneLeg = false) {
  return (p: number): Pose => {
    const t = wave(p);
    const toe: P = [127, FLOOR - 3.5];
    const footDeg = lerp(8, 56, t);
    const ankle = polar(toe, footDeg + 180, B.foot);
    const hip: P = [ankle[0] - 2, ankle[1] - LEG + 0.3];
    const body = spine(hip, 2);
    const stand = (dx: number): Leg => ({ ...leg(hip, add(ankle, [dx, 0]), [1, 0], footDeg), toe: add(toe, [dx, 0]) });
    return { ...body, near: { ...arms(body, 0), ...stand(0) }, far: { ...arms(body, 5), ...(oneLeg ? legDeg(hip, 78, 150, 110) : stand(5)) } };
  };
}

function wallSit(p: number): Pose {
  const hip: P = [72, FLOOR - 41.5];
  const body = spine(hip, 0, 3 * wave(p));
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, add(hip, [24 + dx, -9]), [-1, 0.3]), ...leg(hip, [109 + dx, ANKLE_Y], [1, -1], 8) })) };
}

function stepUp(p: number): Pose {
  const t = wave(p);
  const hip = mix([124, 96], [152, 130 - LEG + 0.4], t);
  const body = spine(hip, lerp(14, 2, t));
  const trail = add(mix([112, ANKLE_Y], [162, 130], t), [0, -10 * Math.sin(Math.PI * t)]);
  return { ...body, near: { ...hang(body), ...leg(hip, [150, 130], [1, -0.3], 8) }, far: { ...hang(body, 5), ...leg(hip, trail, [1, 0], 8 + 20 * Math.sin(Math.PI * t)) } };
}

// ── De frente ────────────────────────────────────────────────────────────────

const FRONT: P = [120, ANKLE_Y - LEG + 0.6];
/** Piernas de frente: una a cada lado, con los pies hacia fuera. */
const frontLegs = (hip: P) => ({ near: leg(hip, [130, ANKLE_Y], [1, 0], 0), far: leg(hip, [110, ANKLE_Y], [-1, 0], 180) });
/** De frente moviendo los brazos en espejo: `hand` da la mano derecha respecto al hombro. */
function frontArms(hand: (t: number) => P, prefer: P = [0.2, 1], time: (p: number) => number = wave, lean: (t: number) => number = () => 0, mirror = true) {
  return (p: number): Pose => {
    const t = time(p);
    const body = spine(FRONT, lean(t));
    const h = hand(t);
    const legs = frontLegs(FRONT);
    return { ...body, near: { ...arm(body.shoulder, add(body.shoulder, h), prefer), ...legs.near }, far: { ...arm(body.shoulder, add(body.shoulder, mirror ? [-h[0], h[1]] : [h[0] - 28, h[1]]), [-prefer[0], prefer[1]]), ...legs.far } };
  };
}
const handsOnHips = (s: Body) => ({ near: arm(s.shoulder, add(s.hip, [9, -12]), [1, 0]), far: arm(s.shoulder, add(s.hip, [-9, -12]), [-1, 0]) });

/** De frente, una pierna se abre o se cierra (`from` → `to`, 90 = recta hacia abajo) y la otra aguanta. */
function frontLeg(from: number, to: number) {
  return (p: number): Pose => {
    const body = spine(FRONT, -3 * wave(p));
    const a = lerp(from, to, wave(p));
    const hands = handsOnHips(body);
    return { ...body, near: { ...hands.near, ...legDeg(FRONT, a, a, a - 82) }, far: { ...hands.far, ...frontLegs(FRONT).far } };
  };
}

function sideSteps(p: number): Pose {
  const a = ramp(p, 0, 0.2) - ramp(p, 0.5, 0.7);
  const b = ramp(p, 0.25, 0.45) - ramp(p, 0.75, 0.95);
  const hip: P = [112 + 8 * (a + b), FRONT[1] + 12];
  const body = spine(hip, 0);
  const hands = handsOnHips(body);
  return { ...body, near: { ...hands.near, ...leg(hip, [124 + 16 * a, ANKLE_Y], [1, 0], 0) }, far: { ...hands.far, ...leg(hip, [100 + 16 * b, ANKLE_Y], [-1, 0], 180) } };
}

function sideLunge(p: number): Pose {
  const t = wave(p);
  const hip = mix([115.5, 93], [138, 112.5], t);
  const body = spine(hip, 8 * t);
  const hands = (dx: number) => arm(body.shoulder, add(body.shoulder, [dx, 16]), [dx > 0 ? 1 : -1, 1]);
  return { ...body, near: { ...hands(5), ...leg(hip, [152, ANKLE_Y], [1, -0.2], 0) }, far: { ...hands(-5), ...leg(hip, [79, ANKLE_Y], [-1, 0], 180) } };
}

/** Sentado de frente en un banco, las rodillas se separan y se juntan (máquinas de abductores y aductores, balón). */
function seatedKnees(from: number, to: number) {
  return (p: number): Pose => {
    const hip: P = [120, SEAT_HIP[1]];
    const body = spine(hip, 0);
    const out = lerp(from, to, wave(p));
    const hands = (s: 1 | -1) => arm(body.shoulder, add(hip, [s * 16, 4]), [s, 0]);
    return { ...body, near: { ...hands(1), ...leg(hip, [120 + out, ANKLE_Y], [1, -1], 0) }, far: { ...hands(-1), ...leg(hip, [120 - out, ANKLE_Y], [-1, -1], 180) } };
  };
}

// ── Banco y máquinas ─────────────────────────────────────────────────────────

const seatLeg = (dx: number): Leg => leg(SEAT_HIP, [134 + dx, ANKLE_Y], [0.3, -1], 8);

function latPulldown(p: number): Pose {
  const t = wave(p);
  const body = spine(SEAT_HIP, lerp(0, -10, t));
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, add(body.shoulder, mix([4, -REACH], [15, -9], t)), [1, 1]), ...seatLeg(dx) })) };
}

/** Sentado con el antebrazo apoyado en el muslo: solo sube y baja la mano (muñeca). */
function wristCurl(p: number): Pose {
  const body = spine(SEAT_HIP, 40);
  return { ...body, ...pair((dx) => ({ ...armDeg(body.shoulder, 105, lerp(10, -18, wave(p))), ...seatLeg(dx) })) };
}

/** Sentado con el codo apoyado en el muslo: el antebrazo sube del todo (curl concentrado). */
function concentrationCurl(p: number): Pose {
  const body = spine(SEAT_HIP, 40);
  return { ...body, near: { ...armDeg(body.shoulder, 105, lerp(62, -72, wave(p))), ...seatLeg(0) }, far: { ...arm(body.shoulder, add(SEAT_HIP, [30, -8]), [-1, 0.3]), ...seatLeg(5) } };
}

function legExtension(p: number): Pose {
  const body = spine(SEAT_HIP, -6);
  const shin = lerp(100, 6, wave(p));
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, add(SEAT_HIP, [2, 8]), [-1, 0]), ...legDeg(SEAT_HIP, 0, shin + dx * 0.4, shin - 85) }), 4) };
}

function seatedCalf(p: number): Pose {
  const t = wave(p);
  const body = spine(SEAT_HIP, 4);
  const toe: P = [143, FLOOR - 3.5];
  const footDeg = lerp(8, 50, t);
  const ankle = polar(toe, footDeg + 180, B.foot);
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, add(SEAT_HIP, [26, -8]), [-1, 0.3]), ...leg(SEAT_HIP, add(ankle, [dx, 0]), [0.3, -1], footDeg), toe: add(toe, [dx, 0]) })) };
}

function legPress(p: number): Pose {
  const t = wave(p);
  const hip: P = [84, 134];
  const body = spine(hip, -42);
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, add(hip, [4, -9]), [-1, 0.4]), ...leg(hip, add(mix([120, 104], [138, 92], t), [dx * 0.6, 0]), [0, -1], -55) })) };
}

function legCurl(p: number): Pose {
  const hip: P = [112, SEAT_HIP[1]];
  const body = spine(hip, 90, 82);
  const shin = lerp(183, 288, wave(p));
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, add(body.shoulder, [10, 16]), [0.5, 1]), ...legDeg(hip, 180, shin + dx * 0.6, shin - 90) })) };
}

function nordic(p: number): Pose {
  const a = lerp(2, 52, wave(p));
  const knee: P = [104, FLOOR - 6];
  const hip = polar(knee, -90 + a, B.thigh);
  const body = spine(hip, a);
  const ankle: P = [knee[0] - B.shin, knee[1]];
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, add(body.shoulder, [14 + dx, 12]), [0, 1]), knee, ankle, toe: polar(ankle, 160, B.foot) })) };
}

/** Tumbado en un banco con el respaldo a `lean` grados (−90 = plano), empujando hacia arriba. */
function lying(hip: P, lean: number, feet: number, hands: (s: Body, t: number, dx: number) => Arm) {
  return (p: number): Pose => {
    const body = spine(hip, lean);
    return { ...body, ...pair((dx) => ({ ...hands(body, wave(p), dx), ...leg(hip, [feet + dx, ANKLE_Y], [0, -1], 8) }), 6) };
  };
}
const pressHands = (depth: P) => (s: Body, t: number, dx: number) => arm(s.shoulder, add(mix(add(s.shoulder, [3, -REACH]), add(s.shoulder, depth), t), [dx * 0.6, 0]), [1, 1]);
const FLAT: P = [128, SEAT_HIP[1]];
const INCLINE: P = [126, 124];
const DECLINE: P = [124, 112];

function hangFrom(lean: number) {
  const shoulder: P = [PULL_BAR[0], PULL_BAR[1] + REACH];
  const hip = polar(shoulder, 90 + lean, TORSO);
  return { hip, body: spine(hip, lean) };
}
function hangHold(p: number): Pose {
  const { hip, body } = hangFrom(3 * Math.sin(2 * Math.PI * p));
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, PULL_BAR, [1, 1]), ...legDeg(hip, 90 + dx * 0.6, 92 + dx * 0.6, 20) })) };
}
function hangLegRaise(p: number): Pose {
  const { hip, body } = hangFrom(-4 * wave(p));
  const a = lerp(88, 2, wave(p));
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, PULL_BAR, [1, 1]), ...legDeg(hip, a + dx * 0.5, a + 4, a - 70) })) };
}

function dips(p: number): Pose {
  const t = wave(p);
  const grip: P = [120, 72];
  const shoulder = mix([118, grip[1] - REACH], [108, 52], t);
  const lean = lerp(4, 20, t);
  const hip = polar(shoulder, 90 + lean, TORSO);
  const body = spine(hip, lean);
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, grip, [-1, -0.3]), ...legDeg(hip, 80 - dx, 150 - dx, 125) }), 8) };
}

function benchDips(p: number): Pose {
  const t = wave(p);
  const grip: P = [92, BENCH_TOP - 4];
  const shoulder = mix([90, grip[1] - REACH + 1], [88, 101], t);
  const hip = polar(shoulder, 72, TORSO);
  const body = spine(hip, -18);
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, grip, [-1, 0]), ...leg(hip, [170 + dx, FLOOR - 8], [0, -1], -70) })) };
}

function backExtension(p: number): Pose {
  const hip: P = [111.6, 98.4];
  const body = spine(hip, lerp(45, 118, wave(p)));
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, add(mix(body.waist, body.shoulder, 0.6), [6, 8]), [1, 1]), ...leg(hip, [60 + dx, 150], [-1, 1], 60) }), 4) };
}

// ── Flexiones y planchas ─────────────────────────────────────────────────────

/** Flexión entre unos tobillos y unas manos a la altura que sea (suelo o banco). */
function pushupAt(ankle: P, handY: number, footDeg = 100) {
  const top = handY - 45.5;
  const at = (sy: number): P => [ankle[0] + Math.sqrt(BOARD * BOARD - (ankle[1] - sy) ** 2), sy];
  const hand: P = [at(top)[0] - 1.4, handY];
  return (p: number): Pose => {
    const shoulder = at(lerp(top, top + 28, wave(p)));
    const { hip, knee, waist } = board(ankle, shoulder);
    const dir = Math.atan2(shoulder[1] - ankle[1], shoulder[0] - ankle[0]) / RAD;
    const limb = (dx: number): Limb => ({ ...arm(shoulder, add(hand, [dx, 0]), [-1, -1]), knee, ankle, toe: polar(ankle, footDeg, B.foot) });
    return { hip, waist, shoulder, head: polar(shoulder, dir - 8, B.neck), near: limb(0), far: limb(7) };
  };
}

/** Colgado boca arriba de una mesa o una barra baja, con los talones en el suelo: se sube el pecho hasta el borde. */
function invertedRow(p: number): Pose {
  const ankle: P = [40, FLOOR - 8];
  const sy = lerp(142, 108, wave(p));
  const shoulder: P = [ankle[0] + Math.sqrt(BOARD * BOARD - (ankle[1] - sy) ** 2), sy];
  const { hip, knee, waist } = board(ankle, shoulder);
  const dir = Math.atan2(shoulder[1] - ankle[1], shoulder[0] - ankle[0]) / RAD;
  const limb = (dx: number): Limb => ({ ...arm(shoulder, [156 + dx, 96], [1, 1]), knee, ankle, toe: polar(ankle, -70, B.foot) });
  return { hip, waist, shoulder, head: polar(shoulder, dir + 6, B.neck), near: limb(0), far: limb(5) };
}

/** En lo alto de una flexión, sin bajar: lo que se mueve lo dicen `hands` y `legs`. */
function highPlank(move: (p: number, base: { hip: P; shoulder: P; hand: P; ankle: P }) => { near: Limb; far: Limb }) {
  const ankle: P = [50, FLOOR - 11];
  const shoulder: P = [ankle[0] + Math.sqrt(BOARD * BOARD - 39 ** 2), FLOOR - 50];
  const hand: P = [161, FLOOR - 4.5];
  const { hip, waist } = board(ankle, shoulder);
  const dir = Math.atan2(shoulder[1] - ankle[1], shoulder[0] - ankle[0]) / RAD;
  return (p: number): Pose => ({ hip, waist, shoulder, head: polar(shoulder, dir - 8, B.neck), ...move(p, { hip, shoulder, hand, ankle }) });
}
const mountain = highPlank((p, b) => {
  const s = Math.sin(2 * Math.PI * p);
  const limb = (side: number, dx: number): Limb => ({ ...arm(b.shoulder, add(b.hand, [dx, 0]), [-1, -1]), ...leg(b.hip, mix(b.ankle, [112, FLOOR - 13], Math.max(0, side * s)), [0.3, -1], 100) });
  return { near: limb(1, 0), far: limb(-1, 7) };
});
const shoulderTap = highPlank((p, b) => {
  const legs = { ...leg(b.hip, b.ankle, [1, 0.3], 100) };
  return { near: { ...arm(b.shoulder, mix(b.hand, add(b.shoulder, [5, 9]), hold(p)), [-1, -1]), ...legs }, far: { ...arm(b.shoulder, add(b.hand, [7, 0]), [-1, -1]), ...legs } };
});

function plankAt(ankle: P, sag = 1.2) {
  return (p: number): Pose => {
    const shoulder: P = [163.5, FLOOR - 4.5 - B.upperArm];
    const { hip, knee, waist } = board(ankle, shoulder, sag * wave(p));
    const dir = Math.atan2(shoulder[1] - ankle[1], shoulder[0] - ankle[0]) / RAD;
    const limb = (dx: number): Limb => {
      const elbow: P = [shoulder[0] + dx, shoulder[1] + Math.sqrt(B.upperArm ** 2 - dx ** 2)];
      return { elbow, hand: [elbow[0] + B.forearm, elbow[1]], knee, ankle, toe: polar(ankle, 100, B.foot) };
    };
    return { hip, waist, shoulder, head: polar(shoulder, dir - 10, B.neck), near: limb(0), far: limb(6) };
  };
}

/** V invertida con la cadera alta (flexión en pica; quieta, el perro boca abajo): baja la cabeza hacia las manos. */
export function pike(depth: (p: number) => number) {
  const ankle: P = [58, FLOOR - 11];
  const hand: P = [152, FLOOR - 4.5];
  const high = ik([95, 87], hand, TORSO, REACH - 0.6, [0, -1]).mid;
  return (p: number): Pose => {
    const shoulder = mix(high, [150, 128], depth(p));
    const hip = ik(ankle, shoulder, LEG, TORSO, [0, -1]).mid;
    const dir = Math.atan2(shoulder[1] - hip[1], shoulder[0] - hip[0]) / RAD;
    const limb = (dx: number): Limb => ({ ...arm(shoulder, add(hand, [dx, 0]), [1, -0.4]), knee: mix(ankle, hip, B.shin / LEG), ankle, toe: polar(ankle, 100, B.foot) });
    return { hip, waist: mix(hip, shoulder, B.lowTorso / TORSO), shoulder, head: polar(shoulder, dir + 12, B.neck), near: limb(0), far: limb(6) };
  };
}

function copenhagen(p: number): Pose {
  const ankle: P = [40, BENCH_TOP - 5];
  const sy = FLOOR - 4.5 - REACH - 0.4;
  const shoulder: P = [ankle[0] + Math.sqrt(BOARD * BOARD - (ankle[1] - sy) ** 2), sy];
  const { hip, knee, waist } = board(ankle, shoulder, -1.4 * wave(p));
  const dir = Math.atan2(shoulder[1] - ankle[1], shoulder[0] - ankle[0]) / RAD;
  const reach = B.upperArm + B.forearm;
  return {
    hip, waist, shoulder, head: polar(shoulder, dir, B.neck),
    near: { elbow: add(shoulder, [0, B.upperArm]), hand: add(shoulder, [0, reach]), knee, ankle, toe: polar(ankle, 20, B.foot) },
    far: { elbow: add(shoulder, [0, -B.upperArm]), hand: add(shoulder, [0, -reach]), ...legDeg(hip, 168, 118 + 6 * wave(p), 30) },
  };
}

function abWheel(p: number): Pose {
  const t = wave(p);
  const knee: P = [66, FLOOR - 6];
  const hip = polar(knee, -90 + lerp(-4, 48, t), B.thigh);
  const lean = lerp(78, 84, t);
  const body = spine(hip, lean, lean - 12);
  const ankle: P = [knee[0] - B.shin, knee[1]];
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, [lerp(118, 176, t), FLOOR - 7], [0, -1]), knee, ankle, toe: polar(ankle, 160, B.foot) })) };
}

function burpee(p: number): Pose {
  // De pie → agachado con las manos en el suelo → plancha → agachado → salto. Cada estado: cadera, inclinación, tobillo, mano y pie.
  const K: [number, number[]][] = [
    [0, [108, 82.3, 2, 108, ANKLE_Y, 111.6, 83.6, 8]], [0.23, [106, 130, 66, 108, ANKLE_Y, 152, 155.5, 8]], [0.42, [111, 125, 71, 42, 149, 152, 155.5, 100]],
    [0.48, [111, 125, 71, 42, 149, 152, 155.5, 100]], [0.68, [106, 130, 66, 108, ANKLE_Y, 152, 155.5, 8]], [0.83, [108, 84, 4, 108, ANKLE_Y, 128, 80, 8]],
    [0.91, [108, 68, 0, 108, 141, 126, 62, 55]], [1, [108, 82.3, 2, 108, ANKLE_Y, 111.6, 83.6, 8]],
  ];
  let i = 0;
  while (i < K.length - 2 && p >= K[i + 1]![0]) i++;
  const [t0, a] = K[i]!; const [t1, b] = K[i + 1]!;
  const v = a.map((x, k) => lerp(x, b[k]!, ramp(p, t0, t1)));
  // Al echar los pies atrás (y al recogerlos) la cadera da un saltito: sin él, las rodillas barrerían el suelo.
  const hop = i === 1 || i === 3 ? 14 * Math.sin(Math.PI * ramp(p, t0, t1)) : 0;
  const hip: P = [v[0]!, v[1]! - hop];
  const body = spine(hip, v[2]!, v[2]! * 0.8);
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, [v[5]! + dx, v[6]!], [-0.3, 1]), ...leg(hip, [v[3]! + dx, v[4]!], [1, 0.5], v[7]!) })) };
}

// ── Suelo, boca arriba ───────────────────────────────────────────────────────

/** Altura de la cadera tumbado en el suelo. */
const LIE_Y = FLOOR - 10.5;
/** Boca arriba con la cabeza a la izquierda; `curl` enrolla el pecho hacia arriba y `neck`, la cabeza. */
function supine(hip: P, curl = 0, neck = curl): Body {
  const waist = polar(hip, 180, B.lowTorso);
  const shoulder = polar(waist, 180 + curl, B.upTorso);
  return { hip, waist, shoulder, head: polar(shoulder, 180 + neck, B.neck) };
}
const SUPINE: P = [118, LIE_Y];
const feetOnFloor = (hip: P, dx: number, x = hip[0] + 48): Leg => leg(hip, [x + dx, ANKLE_Y], [0, -1], 8);
const armsOnFloor = (s: Body, dx: number): Arm => arm(s.shoulder, polar(s.shoulder, 3 - dx * 0.4, REACH), [0, -1]);
const handsBehindHead = (s: Body): Arm => arm(s.shoulder, add(s.head, [3, -3]), [0.3, -1]);

function crunch(hands: (s: Body, dx: number) => Arm) {
  return (p: number): Pose => {
    const t = wave(p);
    const body = supine(SUPINE, 38 * t, 10 + 45 * t);
    return { ...body, ...pair((dx) => ({ ...hands(body, dx), ...feetOnFloor(SUPINE, dx) })) };
  };
}
const weightOnChest = (s: Body): Arm => arm(s.shoulder, add(mix(s.waist, s.shoulder, 0.6), [0, -13]), [0.4, -1]);

function legRaise(p: number): Pose {
  const body = supine(SUPINE, 0, 4);
  const a = lerp(-3, -86, wave(p));
  return { ...body, ...pair((dx) => ({ ...armsOnFloor(body, dx), ...legDeg(SUPINE, a - dx * 0.5, a - dx * 0.5, a - 80) })) };
}

function reverseCrunch(p: number): Pose {
  const t = wave(p);
  const waist: P = [96, LIE_Y];
  const hip = polar(waist, -22 * t, B.lowTorso);
  const shoulder: P = [waist[0] - B.upTorso, LIE_Y];
  const thigh = lerp(-70, -128, t);
  const body: Body = { hip, waist, shoulder, head: polar(shoulder, 184, B.neck) };
  return { ...body, ...pair((dx) => ({ ...armsOnFloor(body, dx), ...legDeg(hip, thigh - dx * 0.5, thigh + 95, thigh + 20) })) };
}

function hollow(p: number): Pose {
  const w = wave(p);
  const body = supine(SUPINE, 18, 30);
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, polar(body.shoulder, 205 + 4 * w + dx * 0.5, REACH), [0, -1]), ...legDeg(SUPINE, -18 - 4 * w - dx * 0.5, -16 - 4 * w, -95) })) };
}

function deadBug(p: number): Pose {
  const s = Math.sin(2 * Math.PI * p);
  const body = supine(SUPINE, 0, 6);
  const limb = (side: number): Limb => {
    const reach = Math.max(0, side * s);
    const stretch = Math.max(0, -side * s);
    return { ...arm(body.shoulder, polar(body.shoulder, lerp(-90, -172, reach), REACH), [0, -1]), ...legDeg(SUPINE, lerp(-96, -14, stretch), lerp(-4, -10, stretch), lerp(-90, -95, stretch)) };
  };
  return { ...body, near: limb(1), far: limb(-1) };
}

function bicycle(p: number): Pose {
  const s = Math.sin(2 * Math.PI * p);
  const body = supine(SUPINE, 30, 48);
  const limb = (side: number): Limb => {
    const out = (1 + side * s) / 2;
    return { ...handsBehindHead(body), ...legDeg(SUPINE, lerp(-112, -22, out), lerp(-12, -16, out), -95) };
  };
  return { ...body, near: limb(1), far: limb(-1) };
}

function russianTwist(p: number): Pose {
  const s = Math.sin(2 * Math.PI * p);
  const hip: P = [112, LIE_Y];
  const body = spine(hip, -38, -26);
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, add(mix(body.waist, body.shoulder, 0.5), [17 + 9 * s + dx, 2]), [0.3, 1]), ...legDeg(hip, -35 - dx * 0.4, 25, -60) })) };
}

function neckLift(p: number): Pose {
  const body = supine(SUPINE, 0, 34 * wave(p));
  return { ...body, ...pair((dx) => ({ ...armsOnFloor(body, dx), ...feetOnFloor(SUPINE, dx) })) };
}

/** Puente: los hombros quedan apoyados (suelo o banco) y la cadera sube. `hipY` da su altura. */
function bridge(shoulder: P, hipY: (t: number) => number, o: { headDeg?: number; ankle?: (t: number) => number; single?: boolean; hands?: (s: Body, dx: number) => Arm } = {}) {
  return (p: number): Pose => {
    const t = wave(p);
    const y = hipY(t);
    const hip: P = [shoulder[0] + Math.sqrt(TORSO ** 2 - (y - shoulder[1]) ** 2), y];
    const body: Body = { hip, waist: mix(hip, shoulder, B.lowTorso / TORSO), shoulder, head: polar(shoulder, o.headDeg ?? 180, B.neck) };
    const feet = (dx: number) => leg(hip, [(o.ankle?.(t) ?? 142) + dx, ANKLE_Y], [0, -1], 8);
    const line = Math.atan2(hip[1] - shoulder[1], hip[0] - shoulder[0]) / RAD;
    const hands = o.hands ?? armsOnFloor;
    return { ...body, near: { ...hands(body, 0), ...feet(0) }, far: { ...hands(body, 5), ...(o.single ? legDeg(hip, line, line, line - 80) : feet(5)) } };
  };
}
const FLOOR_SHOULDER: P = [62, FLOOR - 11.5];
const barOnHips = (s: Body): Arm => arm(s.shoulder, add(s.hip, [2, -9]), [0, -1]);

// ── Suelo, boca abajo y a cuatro apoyos ──────────────────────────────────────

const PRONE: P = [100, LIE_Y];
const proneLegs = (dx: number): Leg => legDeg(PRONE, 180, 180 - dx * 0.3, 150);

function proneLift(p: number): Pose {
  const t = hold(p);
  const body = spine(PRONE, 88 - 6 * t, 84 - 12 * t);
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, polar(body.shoulder, -2 - dx * 0.6 - 22 * t, REACH), [0, -1]), ...proneLegs(dx) })) };
}
function proneNeck(p: number): Pose {
  const body = spine(PRONE, 88, lerp(94, 60, wave(p)));
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, add(body.shoulder, [15 + dx, 5]), [0, -1]), ...proneLegs(dx) })) };
}

/** A cuatro apoyos: manos bajo los hombros y rodillas bajo la cadera. */
const QUAD = (() => {
  const hip: P = [104, FLOOR - 43];
  const shoulder: P = [hip[0] + Math.sqrt(TORSO ** 2 - 81), hip[1] - 9];
  const body: Body = { hip, waist: mix(hip, shoulder, B.lowTorso / TORSO), shoulder, head: polar(shoulder, -15, B.neck) };
  const kneel = (dx: number): Leg => ({ knee: [hip[0] + dx, hip[1] + B.thigh], ankle: [hip[0] + dx - B.shin, hip[1] + B.thigh], toe: polar([hip[0] + dx - B.shin, hip[1] + B.thigh], 160, B.foot) });
  const hand = (dx: number): Arm => arm(shoulder, [shoulder[0] + 1 + dx, FLOOR - 4.5], [-1, 0]);
  return { hip, shoulder, body, kneel, hand };
})();
function donkeyKick(p: number): Pose {
  const thigh = lerp(90, 186, wave(p));
  return { ...QUAD.body, near: { ...QUAD.hand(0), ...legDeg(QUAD.hip, thigh, thigh + 90, thigh + 150) }, far: { ...QUAD.hand(6), ...QUAD.kneel(5) } };
}
function birdDog(p: number): Pose {
  const t = hold(p);
  const back = lerp(90, 180, t);
  return {
    ...QUAD.body,
    near: { ...QUAD.hand(0), ...legDeg(QUAD.hip, back, lerp(180, 181, t), lerp(160, 110, t)) },
    far: { ...arm(QUAD.shoulder, mix([QUAD.shoulder[0] + 7, FLOOR - 4.5], add(QUAD.shoulder, [REACH, -5]), t), [-1, 0.2]), ...QUAD.kneel(5) },
  };
}

// ── Suelo, de lado (visto de frente) ─────────────────────────────────────────

const SIDE: P = [124, FLOOR - 12];
/** Tumbado de lado, cabeza a la izquierda: `near` es la pierna de arriba y `far` la de abajo. */
function sideLying(top: (t: number) => Leg, o: { bottom?: (t: number) => Leg; neck?: (t: number) => number; time?: (p: number) => number } = {}) {
  return (p: number): Pose => {
    const t = (o.time ?? wave)(p);
    const base = spine(SIDE, -90);
    const body: Body = { ...base, head: polar(base.shoulder, 180 + (o.neck?.(t) ?? 0), B.neck) };
    return {
      ...body,
      near: { ...arm(body.shoulder, add(body.shoulder, [15, 7]), [0, -1]), ...top(t) },
      far: { ...arm(body.shoulder, add(body.shoulder, [-19, o.neck ? 9 : 5]), [0, -1]), ...(o.bottom?.(t) ?? legDeg(SIDE, 2, 5, -75)) },
    };
  };
}
const clamShin = (thigh: number) => Math.asin(Math.min(1, (FLOOR - 8 - (SIDE[1] + B.thigh * Math.sin(thigh * RAD))) / B.shin)) / RAD;

// ── Cuello y agarre, de pie ──────────────────────────────────────────────────

const still = (a: number, b: number) => (t: number) => lerp(a, b, t);

/** Postes y respaldos que se repiten. */
const POST: Move['lines'] = [[168, -6, 168, FLOOR - 1, 4], [168, -6, 150, -6, 3]];
const WALL: Move['lines'] = [[58, 6, 58, FLOOR - 1, 3]];
const DIP_BARS: Move['lines'] = [[120, 76, 120, FLOOR - 1, 4], [104, 76, 136, 76, 3], [106, FLOOR - 1, 134, FLOOR - 1, 4]];
const INCLINE_BENCH: Move['lines'] = [[124, 139, 80, 105, 6], [118, 141, 146, 141, 6], [98, 124, 98, FLOOR - 1, 3], [138, 144, 138, FLOOR - 1, 3]];
const DECLINE_BENCH: Move['lines'] = [[138, 122, 56, 142, 6], [130, 127, 130, FLOOR - 1, 3], [66, 144, 66, FLOOR - 1, 3]];
const BOX: Move['lines'] = [[134, 138.5, 182, 138.5, 5], [140, 141, 140, FLOOR - 1, 3], [176, 141, 176, FLOOR - 1, 3]];
const BACK_PAD: Move['lines'] = [[100, 112, 122, 112, 7], [110, 116, 110, FLOOR - 1, 4], [52, 158, 70, 158, 4], [70, 158, 110, 130, 3]];
const PRESS_SLED: Move['lines'] = [[90, 147, 50, 104, 6], [72, 150, 102, 150, 6], [102, 150, 164, 96, 2.5]];
const FLAT_BENCH = { x0: 50, x1: 138 };

const UP: [string, string] = ['Abajo', 'Arriba'];
const DOWN: [string, string] = ['Arriba', 'Abajo'];
const OPEN: [string, string] = ['Cerrado', 'Abierto'];
const HOLD: [string, string] = ['Inicio', 'Aguanta'];

export const STRENGTH_MOVES = {
  // De pie, con los brazos
  barcurl: mv('Curl con barra', 2.6, standElbow(93, 84, -62), UP, ['floor', 'plate']),
  frontraise: mv('Elevación frontal', 2.8, standArms(swing(84, -2)), UP, ['floor', 'dumbbell']),
  yraise: mv('Elevación en Y', 3, standArms(swing(70, -62)), UP, ['floor'], { lines: POST }),
  pushdown: mv('Extensión de tríceps en polea', 2.6, standElbow(92, -38, 80, 6), ['Arriba', 'Abajo'], ['floor'], { lines: POST }),
  overheadext: mv('Extensión de tríceps sobre la cabeza', 2.8, standElbow(-82, 150, 272), UP, ['floor', 'dumbbell']),
  ohpress: mv('Press militar', 3, standArms((t) => mix([9, -2], [3, -REACH], t), [1, 1]), UP, ['floor', 'plate']),
  shrug: mv('Encogimiento de hombros', 2.4, standArms((t) => [2, lerp(REACH, 40, t)], [-1, 0.2]), UP, ['floor', 'dumbbell']),
  barshrug: mv('Encogimiento de hombros con barra', 2.4, standArms((t) => [4, lerp(REACH, 40, t)], [-1, 0.2]), UP, ['floor', 'plate']),
  straightpull: mv('Jalón con los brazos rectos', 3, standArms(swing(-42, 78), [-0.3, 1], () => 12), ['Arriba', 'Abajo'], ['floor'], { lines: POST }),
  facepull: mv('Tirón a la cara', 2.8, standArms((t) => mix([46, -3], [9, -9], t), [-0.2, -1]), ['Brazos estirados', 'A la cara'], ['floor'], { lines: POST }),
  airrow: mv('Remo de pie', 2.6, standArms((t) => mix([46, 6], [4, 12], t), [-1, 0.2]), ['Brazos estirados', 'Codos atrás']),
  pallof: mv('Press Pallof', 3.2, standArms((t) => mix([10, 8], [46, 6], t), [-0.2, 1], () => 2, hold), ['En el pecho', 'Brazos estirados']),
  woodchop: mv('Leñador', 2.8, standArms((t) => mix([24, -34], [26, 40], t), [0.2, 1], (t) => lerp(-2, 14, t)), ['Arriba', 'Abajo'], ['floor'], { lines: POST }),
  crossover: mv('Cruce de poleas', 3, standElbowless(122, 18, 10), OPEN.slice().reverse() as [string, string]),
  crossoverup: mv('Cruce de poleas de abajo arriba', 3, standElbowless(112, -22, 6), UP),
  crossoverdown: mv('Cruce de poleas de arriba abajo', 3, standElbowless(-52, 62, 14), DOWN),
  squeeze: mv('Apretar con la mano', 1.6, standElbow(93, 2, -7), ['Suelta', 'Aprieta']),
  wristroller: mv('Enrollar con las muñecas', 1.4, standArms((t) => [46, lerp(-3, 3, t)]), ['Una mano', 'La otra']),
  platehold: mv('Aguantar el peso con los dedos', 4, standArms((t) => [3, REACH - 1.2 * t], [-1, 0]), HOLD, ['floor', 'plate']),
  wallslide: mv('Deslizar los brazos por la pared', 3.2, standArms((t) => mix([13, -5], [5, -REACH], t), [1, 1], () => 0), UP, ['floor'], { lines: [[99, -14, 99, FLOOR - 1, 3]] }),
  // Cuello, de pie
  chintuck: mv('Barbilla hacia atrás', 3.2, standNeck(still(16, 0), null, hold), ['Cabeza adelantada', 'Barbilla atrás']),
  neckfront: mv('Empujar con la frente', 3.6, standNeck(still(2, 7), [9, -1], hold), HOLD),
  neckside: mv('Empujar con la sien', 3.6, standNeck(still(0, 5), [7, -6], hold), HOLD),
  neckback: mv('Empujar con la nuca', 3.6, standNeck(still(2, -5), [-9, 0], hold), HOLD),
  // Bisagra de cadera
  deadlift: mv('Peso muerto', 3.4, (p) => hinged(DEADLIFT)(p + 0.5), ['Abajo', 'De pie'], ['floor', 'dumbbell']),
  bardeadlift: mv('Peso muerto con barra', 3.4, (p) => hinged(DEADLIFT)(p + 0.5), ['Abajo', 'De pie'], ['floor', 'plate']),
  rdl: mv('Peso muerto rumano', 3.4, hinged(RDL), ['De pie', 'Abajo'], ['floor', 'dumbbell']),
  barrdl: mv('Peso muerto rumano con barra', 3.4, hinged(RDL), ['De pie', 'Abajo'], ['floor', 'plate']),
  goodmorning: mv('Buenos días', 3.4, hinged({ lean: 62, back: 14, drop: 3 }, handsAtHead), ['De pie', 'Inclinado']),
  singlerdl: mv('Peso muerto a una pierna', 3.6, singleRdl, ['De pie', 'Inclinado']),
  bentrow: mv('Remo inclinado', 2.8, bentRow, UP, ['floor', 'dumbbell']),
  barrow: mv('Remo con barra', 2.8, bentRow, UP, ['floor', 'plate']),
  bentfly: mv('Pájaros', 2.8, bentFly, UP, ['floor', 'dumbbell']),
  kickback: mv('Patada de tríceps', 2.6, kickback, ['Codo doblado', 'Brazo estirado'], ['floor', 'dumbbell']),
  // Piernas, de pie y de frente
  calfraise: mv('Elevación de gemelos', 2.4, calfRaise(hang), UP),
  dbcalfraise: mv('Elevación de gemelos con mancuernas', 2.4, calfRaise(hang), UP, ['floor', 'dumbbell']),
  singlecalf: mv('Elevación de gemelos a una pierna', 2.6, calfRaise(hang, true), UP),
  seatedcalf: mv('Elevación de gemelos sentado', 2.4, seatedCalf, UP, ['floor', 'bench']),
  wallsit: mv('Sentadilla en la pared', 4, wallSit, HOLD, ['floor'], { lines: WALL }),
  stepup: mv('Subir a un banco', 3, stepUp, UP, ['floor'], { lines: BOX }),
  lateralraise: mv('Elevación lateral', 2.8, frontArms(swing(78, 4)), UP, ['floor', 'dumbbell']),
  pullapart: mv('Separar los brazos', 2.6, frontArms((t) => mix([5, 12], [46, 0], t)), OPEN),
  hipabduction: mv('Abrir la pierna', 2.8, frontLeg(84, 48), OPEN),
  hipadduction: mv('Cerrar la pierna', 2.8, frontLeg(56, 102), ['Abierta', 'Cruzada']),
  sidesteps: mv('Pasos laterales', 3, sideSteps, ['Juntos', 'Paso']),
  sidelunge: mv('Zancada lateral', 3.2, sideLunge, DOWN),
  seatedabduction: mv('Abrir las rodillas sentado', 2.8, seatedKnees(34, 60), OPEN, ['floor', 'bench'], { bench: { x0: 98, x1: 142 } }),
  seatedadduction: mv('Cerrar las rodillas sentado', 2.8, seatedKnees(60, 34), ['Abierto', 'Cerrado'], ['floor', 'bench'], { bench: { x0: 98, x1: 142 } }),
  kneesqueeze: mv('Apretar entre las rodillas', 3.6, (p) => seatedKnees(37, 34)(hold(p) / 2), ['Suelta', 'Aprieta'], ['floor', 'bench'], { bench: { x0: 98, x1: 142 }, dots: [[120, 134, 9]] }),
  // Banco y máquinas
  latpulldown: mv('Jalón al pecho', 3, latPulldown, ['Arriba', 'Al pecho'], ['floor', 'bench']),
  wristcurl: mv('Curl de muñeca', 1.8, wristCurl, UP, ['floor', 'bench', 'dumbbell']),
  barwristcurl: mv('Curl de muñeca con barra', 1.8, wristCurl, UP, ['floor', 'bench', 'plate']),
  concentrationcurl: mv('Curl concentrado', 2.8, concentrationCurl, UP, ['floor', 'bench', 'dumbbell']),
  legextension: mv('Extensión de cuádriceps', 2.8, legExtension, ['Doblada', 'Estirada'], ['floor', 'bench'], { bench: { x0: 74, x1: 128 } }),
  legcurl: mv('Curl femoral', 2.8, legCurl, ['Estirada', 'Doblada'], ['floor', 'bench'], { bench: { x0: 66, x1: 166 } }),
  legpress: mv('Prensa de piernas', 3, legPress, ['Dobladas', 'Estiradas'], ['floor'], { lines: PRESS_SLED }),
  nordic: mv('Curl nórdico', 4, nordic, ['Arriba', 'Abajo'], ['mat']),
  inclinepress: mv('Press inclinado', 3, lying(INCLINE, -52, 166, pressHands([12, -22])), DOWN, ['floor', 'dumbbell'], { lines: INCLINE_BENCH }),
  barinclinepress: mv('Press inclinado con barra', 3, lying(INCLINE, -52, 166, pressHands([12, -22])), DOWN, ['floor', 'plate'], { lines: INCLINE_BENCH }),
  declinepress: mv('Press declinado', 3, lying(DECLINE, -104, 160, pressHands([10, -22])), DOWN, ['floor', 'dumbbell'], { lines: DECLINE_BENCH }),
  fly: mv('Aperturas', 3.2, lying(FLAT, -90, 168, pressHands([8, -11])), ['Arriba', 'Abiertos'], ['floor', 'bench', 'dumbbell'], { bench: FLAT_BENCH }),
  inclinefly: mv('Aperturas inclinadas', 3.2, lying(INCLINE, -52, 166, pressHands([14, -10])), ['Arriba', 'Abiertos'], ['floor', 'dumbbell'], { lines: INCLINE_BENCH }),
  pullover: mv('Pullover', 3.4, lying(FLAT, -90, 168, (s, t) => arm(s.shoulder, polar(s.shoulder, lerp(-84, -178, t), REACH), [0, -1])), ['Sobre el pecho', 'Tras la cabeza'], ['floor', 'bench', 'dumbbell'], { bench: FLAT_BENCH }),
  skullcrusher: mv('Press francés', 3, lying(FLAT, -90, 168, (s, t) => armDeg(s.shoulder, -97, lerp(-90, -190, t))), ['Arriba', 'A la frente'], ['floor', 'bench', 'plate'], { bench: FLAT_BENCH }),
  backextension: mv('Extensión lumbar', 3.4, (p) => backExtension(p + 0.5), ['Abajo', 'En línea'], ['floor'], { lines: BACK_PAD }),
  dips: mv('Fondos', 3, dips, DOWN, ['floor'], { lines: DIP_BARS }),
  benchdips: mv('Fondos en banco', 3, benchDips, DOWN, ['floor', 'bench'], { bench: { x0: 50, x1: 98 } }),
  hanghold: mv('Colgarse', 4, hangHold, HOLD, ['floor', 'bar'], { extra: [[160, -32]], still: [0.25, 0.75] }),
  hanglegraise: mv('Elevación de piernas colgado', 3.2, hangLegRaise, ['Colgado', 'Piernas arriba'], ['floor', 'bar'], { extra: [[160, -32]] }),
  invertedrow: mv('Remo invertido', 3, invertedRow, ['Colgado', 'Pecho arriba'], ['floor'], { lines: [[132, 91, 204, 91, 5], [196, 94, 196, FLOOR - 1, 3]] }),
  // Flexiones y planchas
  declinepushup: mv('Flexión con los pies elevados', 2.8, pushupAt([46, BENCH_TOP - 11], FLOOR - 4.5), DOWN, ['floor', 'bench'], { bench: { x0: 18, x1: 62 } }),
  inclinepushup: mv('Flexión con las manos elevadas', 2.8, pushupAt([50, FLOOR - 11], BENCH_TOP - 4.5), DOWN, ['floor', 'bench'], { bench: { x0: 128, x1: 176 } }),
  pikepushup: mv('Flexión en pica', 2.8, pike(wave), DOWN),
  mountain: mv('Escaladores', 1.1, mountain, ['Una rodilla', 'La otra'], ['floor'], { still: [0.25, 0.75] }),
  shouldertap: mv('Toque de hombro en plancha', 2.4, shoulderTap, ['Apoyado', 'Toca el hombro']),
  ballplank: mv('Plancha con los pies en un balón', 4, plankAt([46, 124], 1.8), ['Suelta el aire', 'Coge aire'], ['floor'], { dots: [[50, 144, 15]] }),
  copenhagen: mv('Plancha Copenhague', 4, copenhagen, ['Suelta el aire', 'Coge aire'], ['floor', 'bench'], { bench: { x0: 14, x1: 58 } }),
  abwheel: mv('Rueda abdominal', 3.6, abWheel, ['Recogido', 'Estirado'], ['mat', 'dumbbell']),
  burpee: mv('Burpee', 4.6, burpee, ['Plancha', 'Salto'], ['floor'], { still: [0.45, 0.91] }),
  // Suelo, boca arriba
  crunch: mv('Abdominal', 2.6, crunch(handsBehindHead), ['Tumbado', 'Arriba'], ['mat']),
  weightedcrunch: mv('Abdominal con peso', 2.8, crunch(weightOnChest), ['Tumbado', 'Arriba'], ['mat', 'dumbbell']),
  cablecrunch: mv('Crunch en polea', 2.8, cableCrunch, ['Erguido', 'Encogido'], ['mat'], { lines: POST }),
  legraise: mv('Elevación de piernas', 3.2, legRaise, ['Abajo', 'Arriba'], ['mat']),
  reversecrunch: mv('Crunch inverso', 2.8, reverseCrunch, ['Abajo', 'Cadera arriba'], ['mat']),
  hollow: mv('Barca', 4, hollow, HOLD, ['mat']),
  deadbug: mv('Bicho muerto', 3.6, deadBug, ['Un lado', 'El otro'], ['mat'], { still: [0.25, 0.75] }),
  bicycle: mv('Abdominales en bicicleta', 1.8, bicycle, ['Una pierna', 'La otra'], ['mat'], { still: [0.25, 0.75] }),
  russiantwist: mv('Giros rusos', 2, russianTwist, ['A un lado', 'Al otro'], ['mat'], { still: [0.25, 0.75] }),
  vacuum: mv('Vacío abdominal', 5, standArms(() => [3, REACH], [-1, 0], (t) => 4 + 4 * t, hold), ['Coge aire', 'Mete el ombligo']),
  necklift: mv('Levantar la cabeza boca arriba', 3, neckLift, ['Apoyada', 'Arriba'], ['mat']),
  bridge: mv('Puente de glúteo', 3, bridge(FLOOR_SHOULDER, (t) => lerp(LIE_Y - 1, 121, t)), UP, ['mat']),
  singlebridge: mv('Puente de glúteo a una pierna', 3.2, bridge(FLOOR_SHOULDER, (t) => lerp(LIE_Y - 1, 122, t), { single: true }), UP, ['mat']),
  hipthrust: mv('Hip thrust', 3, bridge([70, 119], (t) => lerp(146, 119.5, t), { headDeg: 196, ankle: () => 146, hands: barOnHips }), UP, ['floor', 'bench', 'plate'], { bench: { x0: 28, x1: 76 } }),
  hamslide: mv('Curl femoral deslizando los talones', 3.2, bridge(FLOOR_SHOULDER, (t) => lerp(124, 128, t), { ankle: (t) => lerp(140, 164, t) }), ['Talones cerca', 'Talones lejos'], ['mat']),
  // Suelo, boca abajo y a cuatro apoyos
  pronelift: mv('Elevación de brazos boca abajo', 3.2, proneLift, ['Apoyado', 'Arriba'], ['mat'], { still: [0, 0.5] }),
  proneneck: mv('Levantar la cabeza boca abajo', 3, proneNeck, ['Apoyada', 'Arriba'], ['mat']),
  donkeykick: mv('Patada de glúteo', 2.6, donkeyKick, ['Rodilla abajo', 'Pierna arriba'], ['mat']),
  birddog: mv('Brazo y pierna contrarios', 3.6, birdDog, ['A cuatro apoyos', 'Estirado'], ['mat']),
  // Suelo, de lado
  sideabduction: mv('Abducción de cadera tumbado', 2.8, sideLying((t) => { const a = lerp(-2, -40, t); return legDeg(SIDE, a, a, a - 80); }), UP, ['mat']),
  clam: mv('Almeja', 2.6, sideLying((t) => { const a = lerp(-8, -40, t); return legDeg(SIDE, a, clamShin(a), -60); }), OPEN, ['mat']),
  reverseclam: mv('Almeja invertida', 2.6, sideLying((t) => legDeg(SIDE, -3, lerp(6, -36, t), lerp(-70, -110, t))), ['Pie abajo', 'Pie arriba'], ['mat']),
  innerraise: mv('Elevación de la pierna de abajo', 2.8, sideLying((t) => { const a = lerp(3, -15, t); return legDeg(SIDE, a, a, a - 80); }, { bottom: () => legDeg(SIDE, -50, 86, 6) }), UP, ['mat']),
  sideneck: mv('Levantar la cabeza de lado', 3, sideLying(() => legDeg(SIDE, -3, 0, -80), { neck: (t) => 28 * t }), ['Apoyada', 'Arriba'], ['mat']),
} satisfies Record<string, Move>;

function cableCrunch(p: number): Pose {
  const t = wave(p);
  const knee: P = [120, FLOOR - 6];
  const hip = polar(knee, -96, B.thigh);
  const waist = polar(hip, -90 + lerp(6, 30, t), B.lowTorso);
  const up = lerp(6, 85, t);
  const shoulder = polar(waist, -90 + up, B.upTorso);
  const head = polar(shoulder, -90 + up + 10, B.neck);
  const ankle: P = [knee[0] - B.shin, knee[1]];
  return { hip, waist, shoulder, head, ...pair((dx) => ({ ...armDeg(shoulder, up - 50 + dx, up - 200), knee, ankle, toe: polar(ankle, 160, B.foot) })) };
}
