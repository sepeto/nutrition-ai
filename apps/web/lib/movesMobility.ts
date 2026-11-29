// Movimientos de CARDIO, CALENTAMIENTOS y ESTIRAMIENTOS (y los remos sentado, que comparten postura con el remo de
// máquina). Los de cardio son un ciclo continuo; los estiramientos entran en la postura, la aguantan y salen (`hold`).
// Igual que en movesStrength.ts: sin indicaciones propias (el ejercicio trae sus pasos) y, lo que de perfil no se
// vería, dibujado de frente.
import { ANKLE_Y, B, FLOOR, add, arm, ik, leg, lerp, mix, polar, spine, wave, type Limb, type Move, type P, type Pose } from './moveKit';
import { LEG, REACH, STAND, armDeg, hang, hold, legDeg, mv, pair, pike, standArms, standElbow, standLeg, standNeck, type Body } from './movesStrength';

const TORSO = B.lowTorso + B.upTorso;
const LIE_Y = FLOOR - 10.5;

// ── Cardio ───────────────────────────────────────────────────────────────────

/** Paso o zancada en el sitio: una pierna avanza por el aire mientras la otra retrocede apoyada; brazos al contrario. */
function gait(o: { stride: number; lift: number; lean: number; arms: number; elbow: number; hipY: number }) {
  return (p: number): Pose => {
    const phi = 2 * Math.PI * p;
    const hip: P = [116, o.hipY - 1.5 * Math.abs(Math.cos(phi))];
    const body = spine(hip, o.lean);
    const limb = (side: number): Limb => {
      const air = Math.max(0, side * Math.cos(phi));
      const upper = 90 + o.arms * side * Math.sin(phi);
      return { ...armDeg(body.shoulder, upper, upper - o.elbow), ...leg(hip, [116 + o.stride * side * Math.sin(phi), ANKLE_Y - o.lift * air], [1, -0.2], 8 + 30 * air) };
    };
    return { ...body, near: limb(1), far: limb(-1) };
  };
}
const WALK = { stride: 18, lift: 6, lean: 3, arms: 22, elbow: 15, hipY: 86.5 };
const RUN = { stride: 26, lift: 24, lean: 12, arms: 38, elbow: 85, hipY: 91 };

function cycle(p: number): Pose {
  const phi = 2 * Math.PI * p;
  const hip: P = [92, 96];
  const body = spine(hip, 38, 24);
  const limb = (side: number, dx: number): Limb => ({ ...arm(body.shoulder, [150 + dx, 78], [-0.2, 1]), ...leg(hip, [112 + 11 * side * Math.cos(phi), 132 + 11 * side * Math.sin(phi)], [1, -0.5], 10) });
  return { ...body, near: limb(1, 0), far: limb(-1, 4) };
}

function swim(p: number): Pose {
  const hip: P = [120, 108];
  const body = spine(hip, 90, 84);
  const kick = 7 * Math.sin(4 * Math.PI * p);
  const limb = (side: number): Limb => {
    const a = lerp(-8, 172, wave(p + (side > 0 ? 0 : 0.5)));
    return { ...arm(body.shoulder, polar(body.shoulder, a, REACH), [0, 1]), ...legDeg(hip, 180 + side * kick, 180 + side * kick * 1.6, 180) };
  };
  return { ...body, near: limb(1), far: limb(-1) };
}

/** Sentado tirando hacia el abdomen. `slide` > 0 es el remo de máquina: el asiento corre y las piernas empujan. */
function seatedRow(slide: number) {
  return (p: number): Pose => {
    const t = wave(p);
    const hip: P = slide ? [128 - slide * t, 138] : [92, LIE_Y];
    const body = spine(hip, lerp(slide ? 18 : 10, slide ? -14 : -8, t));
    const feet: P = slide ? [168, 146] : [152, FLOOR - 10];
    return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, add(body.shoulder, mix([44, 12], [6, 16], t)), [-1, 0.2]), ...leg(hip, add(feet, [dx * 0.6, 0]), [0, -1], -75) })) };
  };
}

function racket(p: number): Pose {
  const t = wave(p);
  const body = spine(STAND, lerp(2, 10, t));
  return {
    ...body,
    near: { ...armDeg(body.shoulder, lerp(150, -24, t), lerp(135, -40, t)), ...leg(STAND, [128, ANKLE_Y], [1, 0], 8) },
    far: { ...arm(body.shoulder, add(body.shoulder, [20, 8]), [-0.2, 1]), ...leg(STAND, [100, ANKLE_Y], [1, 0], 8) },
  };
}

function legSwing(p: number): Pose {
  const body = spine(STAND, 2 - 4 * wave(p));
  const a = lerp(118, 34, wave(p));
  return { ...body, near: { ...armDeg(body.shoulder, lerp(60, 120, wave(p)), lerp(40, 100, wave(p))), ...legDeg(STAND, a, a + 8, a - 74) }, far: { ...hang(body, 5), ...standLeg(STAND, -3) } };
}

// ── Calentamientos ───────────────────────────────────────────────────────────

const FRONT: P = [120, ANKLE_Y - LEG + 0.6];
const frontLegs = () => ({ near: leg(FRONT, [130, ANKLE_Y], [1, 0], 0), far: leg(FRONT, [110, ANKLE_Y], [-1, 0], 180) });
/** De frente; `lean` inclina el tronco hacia un lado y cada brazo va a donde diga `hands` (respecto al hombro). */
function frontal(lean: (t: number) => number, hands: (t: number, s: Body) => [P, P], time: (p: number) => number = wave, headLean: (t: number) => number = lean) {
  return (p: number): Pose => {
    const t = time(p);
    const body = spine(FRONT, lean(t), headLean(t));
    const [r, l] = hands(t, body);
    const legs = frontLegs();
    return { ...body, near: { ...arm(body.shoulder, add(body.shoulder, r), [1, 0.6]), ...legs.near }, far: { ...arm(body.shoulder, add(body.shoulder, l), [-1, 0.6]), ...legs.far } };
  };
}
const onHips = (s: Body): [P, P] => [[s.hip[0] - s.shoulder[0] + 9, s.hip[1] - s.shoulder[1] - 12], [s.hip[0] - s.shoulder[0] - 9, s.hip[1] - s.shoulder[1] - 12]];
/** Igual, pero con los brazos dados por ángulos (para lo que cruza por delante del cuerpo sin dar latigazos). */
function frontalArms(lean: (t: number) => number, arms: (t: number, s: Body) => [ReturnType<typeof armDeg>, ReturnType<typeof armDeg>], time: (p: number) => number = wave) {
  return (p: number): Pose => {
    const t = time(p);
    const body = spine(FRONT, lean(t));
    const [r, l] = arms(t, body);
    const legs = frontLegs();
    return { ...body, near: { ...r, ...legs.near }, far: { ...l, ...legs.far } };
  };
}
const twist = frontalArms(() => 0, (t, s) => [armDeg(s.shoulder, lerp(120, 40, t), lerp(50, -30, t)), armDeg(s.shoulder, lerp(140, 60, t), lerp(210, 130, t))], (p) => (1 + Math.sin(2 * Math.PI * p)) / 2);

function halfSquat(p: number): Pose {
  const t = 0.5 * wave(p);
  const hip: P = [lerp(124, 98, t), lerp(ANKLE_Y - LEG, ANKLE_Y - 30, t)];
  const body = spine(hip, lerp(1, 30, t), lerp(1, 10, t));
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, add(polar(body.shoulder, lerp(86, 20, t), 44), [dx, 0]), [-0.3, 1]), ...leg(hip, [124 + dx, ANKLE_Y], [1, 0], 8) })) };
}

// ── Estiramientos ────────────────────────────────────────────────────────────

/** Boca arriba, cabeza a la izquierda. */
function supine(hip: P): Body {
  const waist = polar(hip, 180, B.lowTorso);
  const shoulder = polar(waist, 180, B.upTorso);
  return { hip, waist, shoulder, head: polar(shoulder, 182, B.neck) };
}
const SUPINE: P = [118, LIE_Y];
const flatLeg = (dx = 0) => legDeg(SUPINE, 2 + dx, 3, -80);
const footDown = (dx = 0) => leg(SUPINE, [SUPINE[0] + 46 + dx, ANKLE_Y], [0, -1], 8);
/** Boca arriba: cada pierna va a donde diga `legs`; las manos sujetan la rodilla de delante. */
function onBack(legs: (t: number) => [ReturnType<typeof legDeg>, ReturnType<typeof legDeg>], grab = true) {
  return (p: number): Pose => {
    const body = supine(SUPINE);
    const [near, far] = legs(hold(p));
    const hand = (dx: number) => (grab ? arm(body.shoulder, add(near.knee, [-4 + dx, 3]), [0, -1]) : arm(body.shoulder, polar(body.shoulder, 3, REACH), [0, -1]));
    return { ...body, near: { ...hand(0), ...near }, far: { ...hand(3), ...far } };
  };
}

/** Sentado en el suelo. */
function seatedFloor(lean: (t: number) => number, legs: (t: number) => [ReturnType<typeof legDeg>, ReturnType<typeof legDeg>], hands: (t: number, s: Body, near: ReturnType<typeof legDeg>) => P) {
  return (p: number): Pose => {
    const t = hold(p);
    const hip: P = [96, LIE_Y];
    const body = spine(hip, lean(t));
    const [near, far] = legs(t);
    const target = hands(t, body, near);
    return { ...body, near: { ...arm(body.shoulder, target, [-0.4, 1]), ...near }, far: { ...arm(body.shoulder, add(target, [3, 0]), [-0.4, 1]), ...far } };
  };
}
const SIT: P = [96, LIE_Y];

function childPose(p: number): Pose {
  const t = hold(p);
  const knee: P = [110, FLOOR - 6];
  const hip = polar(knee, lerp(-112, -166, t), B.thigh);
  const lean = lerp(28, 86, t);
  const body = spine(hip, lean, lean + 6);
  const ankle: P = [knee[0] - B.shin, knee[1]];
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, polar(body.shoulder, lerp(60, 6, t) - dx, REACH), [0, -1]), knee, ankle, toe: polar(ankle, 170, B.foot) })) };
}

/** Boca abajo, levantando el pecho: la zona lumbar se arquea (esfinge sobre los antebrazos; cobra sobre las manos). */
function proneArch(low: number, up: number, cobra: boolean) {
  return (p: number): Pose => {
    const t = hold(p);
    const hip: P = [90, LIE_Y];
    const waist = polar(hip, -90 + lerp(86, low, t), B.lowTorso);
    const a = lerp(88, up, t);
    const shoulder = polar(waist, -90 + a, B.upTorso);
    const body: Body = { hip, waist, shoulder, head: polar(shoulder, -90 + a - 22 * t, B.neck) };
    const hands = (dx: number) => (cobra ? arm(shoulder, [126 + dx, FLOOR - 4.5], [-1, 0]) : arm(shoulder, [lerp(183, 153, t) + dx, FLOOR - 7], [-1, 1]));
    return { ...body, ...pair((dx) => ({ ...hands(dx), ...legDeg(hip, 180, 180, 150) })) };
  };
}

const QUAD_HIP: P = [104, FLOOR - 43];
const kneel = (dx: number) => ({ knee: [QUAD_HIP[0] + dx, QUAD_HIP[1] + B.thigh] as P, ankle: [QUAD_HIP[0] + dx - B.shin, QUAD_HIP[1] + B.thigh] as P, toe: polar([QUAD_HIP[0] + dx - B.shin, QUAD_HIP[1] + B.thigh], 160, B.foot) });
function catCow(p: number): Pose {
  const t = wave(p);
  const shoulder: P = [lerp(149, 144, t), QUAD_HIP[1] - 9];
  const waist = ik(QUAD_HIP, shoulder, B.lowTorso, B.upTorso, [0, -1]).mid;
  const body: Body = { hip: QUAD_HIP, waist, shoulder, head: polar(shoulder, lerp(-18, 55, t), B.neck) };
  return { ...body, ...pair((dx) => ({ ...arm(shoulder, [150 + dx, FLOOR - 4.5], [-1, 0]), ...kneel(dx) })) };
}
function threadNeedle(p: number): Pose {
  const t = hold(p);
  const sy = lerp(QUAD_HIP[1] - 9, QUAD_HIP[1] + 9, t);
  const shoulder: P = [QUAD_HIP[0] + Math.sqrt(TORSO ** 2 - (sy - QUAD_HIP[1]) ** 2), sy];
  const body: Body = { hip: QUAD_HIP, waist: mix(QUAD_HIP, shoulder, B.lowTorso / TORSO), shoulder, head: polar(shoulder, lerp(-15, 30, t), B.neck) };
  return { ...body, near: { ...arm(shoulder, mix([150, FLOOR - 4.5], [114, FLOOR - 7], t), [0.3, 1]), ...kneel(0) }, far: { ...arm(shoulder, [156, FLOOR - 4.5], [-1, -0.3]), ...kneel(5) } };
}

function pigeon(p: number): Pose {
  const t = hold(p);
  const hip: P = [118, FLOOR - 14];
  const body = spine(hip, lerp(4, 46, t));
  const front = legDeg(hip, 4, 172, 200);
  return { ...body, near: { ...arm(body.shoulder, [lerp(150, 172, t), FLOOR - 4.5], [-0.3, -1]), ...front }, far: { ...arm(body.shoulder, [lerp(154, 176, t), FLOOR - 4.5], [-0.3, -1]), ...legDeg(hip, 177, 178, 150) } };
}

function hipFlexor(p: number): Pose {
  const t = hold(p);
  const knee: P = [96, FLOOR - 6];
  const hip = polar(knee, lerp(-78, -54, t), B.thigh);
  const body = spine(hip, lerp(2, -5, t));
  const ankle: P = [knee[0] - B.shin, knee[1]];
  const front = leg(hip, [150, ANKLE_Y], [1, -1], 8);
  return { ...body, near: { ...arm(body.shoulder, add(front.knee, [-3, -7]), [-1, 0.3]), ...front }, far: { ...arm(body.shoulder, add(front.knee, [0, -7]), [-1, 0.3]), knee, ankle, toe: polar(ankle, 160, B.foot) } };
}

/** Apoyado en la pared con una pierna atrás: el talón de atrás no se levanta (gemelos). `bend` dobla esa rodilla. */
function calfWall(bend: number) {
  return (p: number): Pose => {
    const t = hold(p);
    const hip: P = [lerp(112, 120, t), 90 + bend];
    const body = spine(hip, lerp(8, 16, t));
    return { ...body, near: { ...arm(body.shoulder, [167, 62], [0, 1]), ...leg(hip, [146, ANKLE_Y], [1, -0.2], 8) }, far: { ...arm(body.shoulder, [167, 68], [0, 1]), ...leg(hip, [92, ANKLE_Y], [1, 0], 8) } };
  };
}

function quadStretch(p: number): Pose {
  const t = hold(p);
  const body = spine(STAND, 2);
  const bent = legDeg(STAND, lerp(88, 104, t), lerp(96, 246, t), lerp(10, 170, t));
  return { ...body, near: { ...arm(body.shoulder, mix(add(body.shoulder, [2, REACH]), bent.ankle, t), [-1, 0.2]), ...bent }, far: { ...hang(body, 5), ...standLeg(STAND, -2) } };
}

/** De pie con una pierna adelantada y estirada, inclinándose sobre ella (isquios). */
function standHam(p: number): Pose {
  const t = hold(p);
  const hip: P = [lerp(112, 100, t), STAND[1] + 6 * t];
  const body = spine(hip, lerp(4, 62, t), lerp(4, 48, t));
  const front = leg(hip, [lerp(134, 138, t), ANKLE_Y - 1], [1, 0], lerp(8, -40, t));
  return { ...body, near: { ...arm(body.shoulder, add(front.knee, [4, 6]), [-0.3, 1]), ...front }, far: { ...arm(body.shoulder, add(front.knee, [8, 8]), [-0.3, 1]), ...leg(hip, [104, ANKLE_Y], [1, 0], 8) } };
}

function latFrame(p: number): Pose {
  const t = hold(p);
  const hip: P = [lerp(112, 94, t), lerp(STAND[1], 98, t)];
  const body = spine(hip, lerp(20, 76, t), lerp(16, 70, t));
  return { ...body, ...pair((dx) => ({ ...arm(body.shoulder, [176, lerp(60, 86, t) + dx], [0, 1]), ...leg(hip, [118 + dx, ANKLE_Y], [1, 0], 8) })) };
}

function hug(p: number): Pose {
  const t = hold(p);
  const waist = polar(STAND, -90, B.lowTorso);
  const up = lerp(2, 26, t);
  const shoulder = polar(waist, -90 + up, B.upTorso);
  const body: Body = { hip: STAND, waist, shoulder, head: polar(shoulder, -90 + up + 18 * t, B.neck) };
  return { ...body, ...pair((dx) => ({ ...arm(shoulder, add(shoulder, mix([10, 30], [34, 8], t)), [-0.2, 1]), ...standLeg(STAND, dx) })) };
}

/** De frente, un brazo cruza por delante del pecho y el otro lo sujeta por el codo. */
const crossArm = frontal(() => 0, (t) => [[lerp(8, -38, t), lerp(40, 5, t)], [lerp(-8, -14, t), lerp(40, 12, t)]], hold);
const sideBend = frontalArms((t) => 22 * t, (t, s) => [arm(s.shoulder, add(s.hip, [9, -12]), [1, 0]), armDeg(s.shoulder, lerp(100, 292, t), lerp(96, 312, t))], hold);
const earToShoulder = frontal(() => 0, (_t, s) => onHips(s), hold, (t) => 30 * t);
const neckRoll = frontal(() => 0, (_t, s) => onHips(s), (p) => Math.sin(2 * Math.PI * p), (t) => 16 * t);
const armsOpen = frontalArms(() => 0, (t, s) => [armDeg(s.shoulder, lerp(60, 8, t), lerp(150, 4, t)), armDeg(s.shoulder, lerp(120, 172, t), lerp(30, 176, t))]);

const still = (a: number, b: number) => (t: number) => lerp(a, b, t);
const DOOR: Move['lines'] = [[96, -4, 96, FLOOR - 1, 3]];
const FAR_WALL: Move['lines'] = [[174, -4, 174, FLOOR - 1, 3]];
const FRAME: Move['lines'] = [[182, -4, 182, FLOOR - 1, 3]];
const BIKE: Move['lines'] = [[70, 138, 112, 136, 3], [112, 136, 92, 106, 3], [84, 106, 100, 106, 5], [112, 136, 150, 84, 3], [158, 138, 150, 80, 3], [144, 78, 156, 78, 4]];
const WATER: Move['lines'] = [[52, 97, 204, 97, 1.5]];
const RAIL: Move['lines'] = [[84, 150, 184, 150, 3], [172, 150, 176, 120, 3]];
const IN: [string, string] = ['Inicio', 'Estirando'];
const SIDES: [string, string] = ['Un lado', 'El otro'];
const HALF = { still: [0, 0.5] as [number, number] };
const QUARTERS = { still: [0.25, 0.75] as [number, number] };

export const MOBILITY_MOVES = {
  // Cardio
  walk: mv('Caminar', 1.2, gait(WALK), SIDES, ['floor'], QUARTERS),
  farmerwalk: mv('Paseo del granjero', 1.4, gait({ ...WALK, arms: 3, elbow: 4, stride: 14 }), SIDES, ['floor', 'dumbbell'], QUARTERS),
  run: mv('Correr', 0.8, gait(RUN), SIDES, ['floor'], QUARTERS),
  elliptical: mv('Elíptica', 1.3, gait({ stride: 18, lift: 5, lean: 6, arms: 22, elbow: 50, hipY: 87 }), SIDES, ['floor'], QUARTERS),
  cycle: mv('Bicicleta', 1.1, cycle, SIDES, ['floor'], { ...QUARTERS, lines: BIKE, dots: [[70, 138, 21], [158, 138, 21]] }),
  swim: mv('Natación', 1.8, swim, SIDES, [], { lines: WATER }),
  rower: mv('Remo en máquina', 2.4, seatedRow(32), ['Recogido', 'Tirón'], ['floor'], { lines: RAIL }),
  seatedrow: mv('Remo sentado', 2.8, seatedRow(0), ['Brazos estirados', 'Al abdomen'], ['mat']),
  yoga: mv('Yoga: perro boca abajo', 5, pike((p) => 0.1 * wave(p)), ['Suelta el aire', 'Coge aire']),
  pilates: mv('Pilates: brazo y pierna contrarios', 4, (p) => MOBILITY_BASE.deadbug(p), SIDES, ['mat'], QUARTERS),
  racket: mv('Golpe de raqueta', 1.6, racket, ['Armado', 'Golpe']),
  kick: mv('Golpeo de balón', 1.6, legSwing, ['Atrás', 'Golpeo'], ['floor'], { dots: [[150, 152, 7]] }),
  // Calentamientos
  armsopen: mv('Abrir y cerrar los brazos', 2.2, armsOpen, ['Cerrados', 'Abiertos']),
  armcircle: mv('Círculos de brazos', 2.6, standArms((t) => polar([0, 0], lerp(88, -150, t), REACH)), ['Abajo', 'Atrás']),
  elbowflex: mv('Flexión y extensión de codos', 2, standElbow(93, 84, -62), ['Estirados', 'Doblados']),
  wristcircle: mv('Círculos de muñecas', 1.6, standElbow(93, 6, -10), SIDES),
  twist: mv('Giros de tronco', 2.2, twist, SIDES, ['floor'], QUARTERS),
  shrugfree: mv('Hombros arriba y atrás', 2.2, standArms((t) => [lerp(2, -3, t), lerp(REACH, 41, t)], [-1, 0.2]), ['Abajo', 'Arriba']),
  halfsquat: mv('Sentadilla a medio recorrido', 2.4, halfSquat, ['De pie', 'A medias']),
  legswing: mv('Balanceo de pierna', 1.8, legSwing, ['Atrás', 'Delante']),
  neckroll: mv('Cuello de lado a lado', 4, neckRoll, SIDES, ['floor'], QUARTERS),
  // Estiramientos: pecho, hombros y brazos
  cheststretch: mv('Pecho en la puerta', 5, standArms((t) => polar([0, 0], lerp(100, 172, t), 40), [0, -1], (t) => 2 + 6 * t, hold), IN, ['floor'], { ...HALF, lines: DOOR }),
  cheststretchlow: mv('Pecho en la puerta, codo bajo', 5, standArms((t) => polar([0, 0], lerp(100, 148, t), 42), [0, -1], (t) => 2 + 6 * t, hold), IN, ['floor'], { lines: DOOR }),
  cheststretchhigh: mv('Pecho en la puerta, codo alto', 5, standArms((t) => polar([0, 0], lerp(100, 204, t), 40), [0, -1], (t) => 2 + 6 * t, hold), IN, ['floor'], { lines: DOOR }),
  handsback: mv('Manos atrás', 5, standArms((t) => polar([0, 0], lerp(104, 142, t), REACH), [-1, 0], (t) => 2 - 5 * t, hold), IN),
  bicepswall: mv('Bíceps en la pared', 5, standArms((t) => polar([0, 0], lerp(100, 176, t), REACH), [0, -1], () => 2, hold), IN, ['floor'], { lines: DOOR }),
  crossarm: mv('Hombro cruzado', 5, crossArm, IN),
  armbehind: mv('Brazo por detrás de la espalda', 5, standArms((t) => mix([2, REACH], [-11, 30], t), [-1, 0.2], () => 2, hold), IN),
  tricepstretch: mv('Tríceps tras la cabeza', 5, standElbow(-84, 96, 160, 2, hold), IN),
  forearmstretch: mv('Antebrazo', 5, standArms((t) => polar([0, 0], lerp(70, 4, t), REACH), [-0.3, 1], () => 2, hold), IN),
  hug: mv('Abrazo redondeando la espalda', 5, hug, IN),
  // Estiramientos: espalda, abdomen y cuello
  kneestochest: mv('Rodillas al pecho', 5, onBack((t) => { const a = lerp(-62, -128, t); return [legDeg(SUPINE, a, a + 138, a + 60), legDeg(SUPINE, a - 4, a + 134, a + 56)]; }), IN, ['mat']),
  supinetwist: mv('Giro tumbado', 5, onBack((t) => { const a = lerp(-78, -24, t); const shin = a + lerp(96, 54, t); return [legDeg(SUPINE, a, shin, shin - 85), legDeg(SUPINE, a - 5, shin - 4, shin - 89)]; }, false), IN, ['mat']),
  childpose: mv('Postura del niño', 5, childPose, IN, ['mat']),
  sphinx: mv('Esfinge', 5, proneArch(80, 50, false), IN, ['mat']),
  cobra: mv('Cobra', 5, proneArch(60, 20, true), IN, ['mat']),
  catcow: mv('Gato y vaca', 4, catCow, ['Espalda plana', 'Espalda redonda'], ['mat']),
  threadneedle: mv('Enhebrar la aguja', 5, threadNeedle, IN, ['mat']),
  latframe: mv('Dorsales agarrado a un marco', 5, latFrame, IN, ['floor'], { lines: FRAME }),
  sidebend: mv('Inclinación lateral', 5, sideBend, IN),
  neckdown: mv('Barbilla al pecho', 5, standNeck(still(2, 40), null, hold), IN),
  neckupstretch: mv('Barbilla al techo', 5, standNeck(still(2, -30), null, hold), IN),
  eartoshoulder: mv('Oreja al hombro', 5, earToShoulder, IN),
  // Estiramientos: cadera y piernas
  figurefour: mv('Tobillo sobre la rodilla', 5, onBack((t) => [legDeg(SUPINE, lerp(-58, -96, t), 62, -30), footDown(4)]), IN, ['mat']),
  pigeon: mv('Postura de la paloma', 5, pigeon, IN, ['mat']),
  seatedknee: mv('Rodilla al pecho sentado', 5, seatedFloor(() => -4, (t) => [legDeg(SIT, lerp(-40, -68, t), 70, 0), legDeg(SIT, 2, 3, -80)], (_t, _s, near) => add(near.knee, [3, 5])), IN, ['mat']),
  supineham: mv('Isquios tumbado', 5, onBack((t) => { const a = lerp(-38, -88, t); return [legDeg(SUPINE, a, a, a - 80), flatLeg()]; }), IN, ['mat']),
  standham: mv('Isquios de pie', 5, standHam, IN),
  quadstretch: mv('Cuádriceps de pie', 5, quadStretch, IN),
  hipflexor: mv('Cadera en zancada', 5, hipFlexor, IN, ['mat']),
  butterfly: mv('Mariposa', 5, seatedFloor((t) => 24 * t, (t) => [legDeg(SIT, lerp(-22, -8, t), 166, 150), legDeg(SIT, lerp(-26, -12, t), 168, 150)], (_t, _s, near) => add(near.ankle, [2, -5])), IN, ['mat']),
  calfwall: mv('Gemelos en la pared', 5, calfWall(0), IN, ['floor'], { lines: FAR_WALL }),
  calfbent: mv('Gemelos con la rodilla doblada', 5, calfWall(9), IN, ['floor'], { lines: FAR_WALL }),
} satisfies Record<string, Move>;

/** Posturas que se reutilizan con otro nombre (el «bicho muerto» de fuerza es también el ejemplo de Pilates). */
const MOBILITY_BASE = {
  deadbug: (p: number): Pose => {
    const s = Math.sin(2 * Math.PI * p);
    const body = supine(SUPINE);
    const limb = (side: number): Limb => {
      const reach = Math.max(0, side * s);
      const stretch = Math.max(0, -side * s);
      return { ...arm(body.shoulder, polar(body.shoulder, lerp(-90, -172, reach), REACH), [0, -1]), ...legDeg(SUPINE, lerp(-96, -14, stretch), lerp(-4, -10, stretch), lerp(-90, -95, stretch)) };
    };
    return { ...body, near: limb(1), far: limb(-1) };
  },
};
