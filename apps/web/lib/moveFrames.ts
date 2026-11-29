// Animaciones de movimientos («Cómo se hace»): por cada movimiento, una función que da la postura en cada instante del
// ciclo (las piezas y la geometría están en moveKit.ts) y el paso de posturas a fotogramas, que `MoveAnimation.tsx`
// pinta como fotogramas clave de CSS. Aquí están los primeros movimientos, con sus indicaciones de técnica; el resto,
// en movesStrength.ts (fuerza) y movesMobility.ts (cardio, calentar y estirar). Sin React ni DOM, con tests.
import type { MoveAnimationId } from '@nutrition/shared';
import { ANKLE_Y, B, BENCH_TOP, BOARD, FLOOR, PULL_BAR, RAD, SEAT_HIP, STAGE, add, arm, board, leg, lerp, mix, polar, ramp, spine, wave, type Frame, type Limb, type LimbAngles, type Move, type P, type Pose } from './moveKit';
import { STRENGTH_MOVES } from './movesStrength';
import { MOBILITY_MOVES } from './movesMobility';

export * from './moveKit';

// ── Movimientos ──────────────────────────────────────────────────────────────

function pushup(p: number): Pose {
  const t = wave(p);
  // El cuerpo gira rígido sobre las puntas de los pies: el hombro recorre un arco de radio fijo.
  const ankle: P = [50, FLOOR - 11];
  const sy = lerp(FLOOR - 50, FLOOR - 21, t);
  const shoulder: P = [ankle[0] + Math.sqrt(BOARD * BOARD - (ankle[1] - sy) ** 2), sy];
  const { hip, knee, waist } = board(ankle, shoulder);
  const dir = Math.atan2(shoulder[1] - ankle[1], shoulder[0] - ankle[0]) / RAD;
  const head = polar(shoulder, dir - 8, B.neck);
  const hand: P = [161, FLOOR - 4.5];
  const limb = (dx: number): Limb => ({ ...arm(shoulder, add(hand, [dx, 0]), [-1, -1]), knee, ankle, toe: polar(ankle, 100, B.foot) });
  return { hip, waist, shoulder, head, near: limb(0), far: limb(7) };
}

function plank(p: number): Pose {
  const t = wave(p);
  const ankle: P = [46, FLOOR - 11];
  const shoulder: P = [163.5, FLOOR - 4.5 - B.upperArm];
  const { hip, knee, waist } = board(ankle, shoulder, 1.2 * t);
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
  // Arriba, de pie del todo: cadera en la vertical del tobillo y a la altura justa de la pierna estirada (rodilla a 180°).
  const hip: P = [lerp(124, 96, t), lerp(ANKLE_Y - (B.thigh + B.shin), ANKLE_Y - 30, t)];
  const body = spine(hip, lerp(1, 36, t), lerp(1, 14, t));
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
  const hip: P = [115.5, ANKLE_Y - 72.9];
  const body = spine(hip, 2);
  const limb = (dx: number): Limb => {
    const elbow = polar(body.shoulder, 93, B.upperArm);
    return { elbow, hand: polar(elbow, lerp(84, -62, t), B.forearm), ...leg(hip, add(ankle, [dx, 0]), [1, 0], 8) };
  };
  return { ...body, near: limb(0), far: limb(5) };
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

/** Sentadilla con el tronco más erguido (goblet, con press): cadera y columna para una profundidad `t` (0-1). */
function uprightSquat(t: number, lean: number) {
  const hip: P = [lerp(124, 98, t), lerp(ANKLE_Y - (B.thigh + B.shin), ANKLE_Y - 30, t)];
  return { hip, body: spine(hip, lerp(1, lean, t), lerp(1, 10, t)) };
}
const SQUAT_ANKLE: P = [124, ANKLE_Y];
const squatLegs = (hip: P, dx: number) => leg(hip, add(SQUAT_ANKLE, [dx, 0]), [1, 0], 8);

function goblet(p: number): Pose {
  const t = wave(p);
  const { hip, body } = uprightSquat(t, 26);
  // La mancuerna va pegada al pecho todo el recorrido: las dos manos en el mismo punto.
  const hand = polar(mix(body.waist, body.shoulder, 0.7), lerp(1, 26, t), 14);
  const limb = (dx: number): Limb => ({ ...arm(body.shoulder, hand, [0, 1]), ...squatLegs(hip, dx) });
  return { ...body, near: limb(0), far: limb(5) };
}

function backSquat(p: number): Pose {
  const t = wave(p);
  const hip: P = [lerp(124, 96, t), lerp(ANKLE_Y - (B.thigh + B.shin), ANKLE_Y - 30, t)];
  const body = spine(hip, lerp(1, 33, t), lerp(1, 12, t));
  // La barra descansa sobre los trapecios: las manos la sujetan justo detrás del hombro.
  const limb = (dx: number): Limb => ({ ...arm(body.shoulder, add(body.shoulder, [-7, -2]), [-0.4, 1]), ...squatLegs(hip, dx) });
  return { ...body, near: limb(0), far: limb(5) };
}

function thruster(p: number): Pose {
  // Ciclo: baja a sentadilla con las mancuernas en los hombros, sube y, con ese impulso, empuja arriba; vuelve a los hombros.
  const sq = ramp(p, 0, 0.26) - ramp(p, 0.3, 0.54);
  const up = ramp(p, 0.48, 0.7) - ramp(p, 0.76, 0.97);
  const { hip, body } = uprightSquat(sq, 28);
  const hand = mix(add(body.shoulder, [10, -3]), add(body.shoulder, [2, -(B.upperArm + B.forearm) + 0.6]), up);
  const limb = (dx: number): Limb => ({ ...arm(body.shoulder, add(hand, [dx * 0.6, 0]), [1, 1]), ...squatLegs(hip, dx) });
  return { ...body, near: limb(0), far: limb(5) };
}

function jumpSquat(p: number): Pose {
  // Baja, salta estirándose del todo y amortigua al caer.
  const sq = ramp(p, 0, 0.3) - ramp(p, 0.34, 0.5) + 0.22 * (ramp(p, 0.84, 0.92) - ramp(p, 0.92, 1));
  const air = p > 0.5 && p < 0.86 ? Math.sin((Math.PI * (p - 0.5)) / 0.36) : 0;
  const h = 15 * air;
  const hip: P = [lerp(124, 98, sq), lerp(ANKLE_Y - (B.thigh + B.shin), ANKLE_Y - 30, sq) - h];
  const body = spine(hip, lerp(1, 34, sq), lerp(1, 12, sq));
  const hand = polar(body.shoulder, 86 - 80 * sq + 24 * air, 46);
  const footDeg = 8 + Math.min(1, h / 6) * 50;
  const limb = (dx: number): Limb => ({ ...arm(body.shoulder, add(hand, [dx, 0]), [-0.3, 1]), ...leg(hip, [124 + dx, ANKLE_Y - h], [1, 0], footDeg) });
  return { ...body, near: limb(0), far: limb(5) };
}

function bulgarian(p: number): Pose {
  const t = wave(p);
  const hip: P = [112, lerp(ANKLE_Y - 68, ANKLE_Y - 44, t)];
  const body = spine(hip, lerp(4, 12, t), 4);
  const hands = (dx: number) => arm(body.shoulder, add(hip, [6 + dx, -5]), [-1, 0.2]);
  const front = leg(hip, [134, ANKLE_Y], [1, -0.2], 8);
  // El empeine de la pierna de atrás descansa sobre el banco.
  const back = leg(hip, [72, BENCH_TOP - 5], [0.2, 1], 172);
  return { ...body, near: { ...hands(0), ...front }, far: { ...hands(4), ...back } };
}

function benchPress(p: number): Pose {
  const t = wave(p);
  // Tumbado boca arriba: el tronco apunta a la izquierda y los pies se apoyan en el suelo.
  const hip: P = [128, SEAT_HIP[1]];
  const body = spine(hip, -90);
  const hand = mix(add(body.shoulder, [3, -(B.upperArm + B.forearm) + 0.6]), add(body.shoulder, [12, -24]), t);
  const limb = (dx: number): Limb => ({ ...arm(body.shoulder, add(hand, [dx * 0.6, 0]), [1, 1]), ...leg(hip, [168 + dx, ANKLE_Y], [0, -1], 8) });
  return { ...body, near: limb(0), far: limb(6) };
}

function pullup(p: number): Pose {
  const t = wave(p);
  // Colgado con los brazos estirados (hombro bajo la barra) → barbilla por encima, con el hombro algo por detrás.
  const shoulder = mix([PULL_BAR[0], PULL_BAR[1] + B.upperArm + B.forearm - 0.4], [108, -16], t);
  const lean = lerp(0, -9, t);
  const hip = polar(shoulder, 90 + lean, B.lowTorso + B.upTorso);
  const body = spine(hip, lean, lean + 8 * t);
  // Piernas recogidas hacia atrás con los tobillos cruzados: no tocan el suelo ni se balancean.
  const legs = (thighDeg: number, shinDeg: number) => {
    const knee = polar(hip, thighDeg, B.thigh);
    const ankle = polar(knee, shinDeg, B.shin);
    return { knee, ankle, toe: polar(ankle, shinDeg - 25, B.foot) };
  };
  const limb = (thighDeg: number, shinDeg: number): Limb => ({ ...arm(body.shoulder, PULL_BAR, [1, 1]), ...legs(thighDeg, shinDeg) });
  return { ...body, near: limb(80 - 6 * t, 150), far: limb(72 - 6 * t, 138) };
}

function sidePlank(p: number): Pose {
  const t = wave(p);
  // De lado sobre un brazo estirado: el cuerpo es una tabla inclinada, un brazo al suelo y el otro al techo.
  const ankle: P = [40, FLOOR - 5];
  const reach = B.upperArm + B.forearm;
  const sy = FLOOR - 4.5 - reach;
  const shoulder: P = [ankle[0] + Math.sqrt(BOARD * BOARD - (ankle[1] - sy) ** 2), sy];
  const { hip, knee, waist } = board(ankle, shoulder, -1.4 * t);
  const dir = Math.atan2(shoulder[1] - ankle[1], shoulder[0] - ankle[0]) / RAD;
  const head = polar(shoulder, dir, B.neck);
  const legs = { knee, ankle, toe: polar(ankle, 20, B.foot) };
  const down: Limb = { elbow: add(shoulder, [0, B.upperArm]), hand: add(shoulder, [0, reach]), ...legs };
  const up: Limb = { elbow: add(shoulder, [0, -B.upperArm]), hand: add(shoulder, [0, -reach]), ...legs };
  return { hip, waist, shoulder, head, near: down, far: up };
}

function superman(p: number): Pose {
  // Boca abajo: sube a la vez pecho, brazos y piernas, aguanta un instante arriba y baja.
  const t = ramp(p, 0.05, 0.35) - ramp(p, 0.6, 0.9);
  const hip: P = [100, FLOOR - 10.5];
  const body = spine(hip, 88 - 15 * t, 80 - 30 * t);
  const limb = (off: number): Limb => {
    const hand = polar(body.shoulder, -(2 + off) - 20 * t, B.upperArm + B.forearm - 0.3);
    const knee = polar(hip, 180 + (9 + off) * t, B.thigh);
    const ankle = polar(knee, 180 + (13 + off) * t, B.shin);
    return { ...arm(body.shoulder, hand, [0, -1]), knee, ankle, toe: polar(ankle, 180 + (13 + off) * t, B.foot) };
  };
  return { ...body, near: limb(0), far: limb(5) };
}

/** Radio de la comba (del puño al punto más lejano) y dónde va el puño respecto a la cadera. */
export const ROPE = { radius: 85, hand: [10, -4] as P };

function jumpRope(p: number): Pose {
  // Saltos cortos: en p = 0,5 se está en el aire y la comba pasa por debajo de los pies.
  const h = 9 * wave(p);
  const hip: P = [118, ANKLE_Y - (B.thigh + B.shin) + 3 - h];
  const body = spine(hip, 3);
  const footDeg = 8 + Math.min(1, h / 5) * 45;
  const limb = (dx: number): Limb => ({ ...arm(body.shoulder, add(hip, ROPE.hand), [-1, 0]), ...leg(hip, [118 + dx, ANKLE_Y - 0.95 * h], [1, 0], footDeg) });
  return { ...body, near: limb(0), far: limb(4) };
}

function highKnees(p: number): Pose {
  // Carrera en el sitio: una rodilla sube a la altura de la cadera mientras el brazo contrario va delante.
  const s = Math.sin(2 * Math.PI * p);
  const hip: P = [116, ANKLE_Y - (B.thigh + B.shin) + 2.5 - 2.5 * Math.abs(s)];
  const body = spine(hip, 6);
  const limb = (side: number): Limb => {
    const lift = Math.max(0, side * s);
    const swing = -side * s;
    const elbow = polar(body.shoulder, 90 - 38 * swing, B.upperArm);
    const hand = polar(elbow, 90 - 38 * swing - 85, B.forearm);
    return { elbow, hand, ...leg(hip, mix([116, ANKLE_Y], [132, ANKLE_Y - 52], lift), [1, -0.3], 8 + 42 * lift) };
  };
  return { ...body, near: limb(1), far: limb(-1) };
}

const FIRST_MOVES = {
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
  press: {
    title: 'Press de hombros', seconds: 2.8, pose: press, still: [0, 0.5], stillLabels: ['Abajo', 'Arriba'], props: ['floor', 'bench', 'dumbbell'], planted: ['near.ankle', 'far.ankle'],
    cues: ['Mancuernas a la altura de las orejas, antebrazos verticales.', 'Empuja hacia arriba sin arquear la zona lumbar.', 'Baja controlando hasta la altura de los hombros.'],
  },
  curl: {
    title: 'Curl de bíceps', seconds: 2.6, pose: curl, still: [0, 0.5], stillLabels: ['Abajo', 'Arriba'], props: ['floor', 'dumbbell'], planted: ['near.ankle', 'far.ankle'],
    cues: ['Codos pegados al costado: solo se mueve el antebrazo.', 'Sube sin balancear el cuerpo.', 'Baja despacio hasta estirar casi del todo.'],
  },
  goblet: {
    title: 'Sentadilla goblet', seconds: 3, pose: goblet, still: [0, 0.5], stillLabels: ['De pie', 'Abajo'], props: ['floor', 'dumbbell'], planted: ['near.ankle', 'far.ankle'],
    cues: ['Mancuerna pegada al pecho, codos hacia abajo.', 'Baja entre las rodillas con el tronco erguido.', 'Talones en el suelo; sube empujando el suelo.'],
  },
  backsquat: {
    title: 'Sentadilla con barra', seconds: 3.2, pose: backSquat, still: [0, 0.5], stillLabels: ['De pie', 'Abajo'], props: ['floor', 'plate'], planted: ['near.ankle', 'far.ankle'],
    cues: ['Barra sobre los trapecios, no sobre el cuello.', 'Coge aire, aprieta el abdomen y baja con la espalda recta.', 'Sube sin que las rodillas se junten.'],
  },
  thruster: {
    title: 'Sentadilla con press', seconds: 3.4, pose: thruster, still: [0.28, 0.73], stillLabels: ['Abajo', 'Arriba'], props: ['floor', 'dumbbell'], planted: ['near.ankle', 'far.ankle'],
    cues: ['Mancuernas en los hombros, codos por delante.', 'Baja a sentadilla y sube con fuerza.', 'Aprovecha ese impulso para empujar las mancuernas arriba.'],
  },
  jumpsquat: {
    title: 'Sentadilla con salto', seconds: 2.6, pose: jumpSquat, still: [0.32, 0.68], stillLabels: ['Abajo', 'Salto'], props: ['floor'], planted: [],
    cues: ['Baja a sentadilla y salta estirando todo el cuerpo.', 'Cae suave, de la punta al talón.', 'Amortigua doblando las rodillas y enlaza la siguiente.'],
  },
  bulgarian: {
    title: 'Sentadilla búlgara', seconds: 3.2, pose: bulgarian, still: [0, 0.5], stillLabels: ['Arriba', 'Abajo'], props: ['floor', 'bench'], planted: ['near.ankle', 'far.ankle'], bench: { x0: 46, x1: 90 },
    cues: ['Empeine de atrás apoyado en el banco.', 'Baja recto: el peso va en la pierna de delante.', 'La rodilla de delante sigue la línea del pie.'],
  },
  benchpress: {
    title: 'Press de banca', seconds: 3, pose: benchPress, still: [0, 0.5], stillLabels: ['Arriba', 'Abajo'], props: ['floor', 'bench', 'plate'], planted: ['near.ankle', 'far.ankle'], bench: { x0: 50, x1: 138 },
    cues: ['Pies firmes en el suelo y escápulas juntas contra el banco.', 'Baja la barra controlada hasta el pecho.', 'Empuja hasta estirar los brazos, sin despegar la cadera.'],
  },
  dbbench: {
    title: 'Press de pecho con mancuernas', seconds: 3, pose: benchPress, still: [0, 0.5], stillLabels: ['Arriba', 'Abajo'], props: ['floor', 'bench', 'dumbbell'], planted: ['near.ankle', 'far.ankle'], bench: { x0: 50, x1: 138 },
    cues: ['Pies firmes en el suelo y escápulas juntas contra el banco.', 'Baja las mancuernas a los lados del pecho.', 'Empuja hasta estirar los brazos, sin chocarlas.'],
  },
  pullup: {
    title: 'Dominada', seconds: 3.4, pose: pullup, still: [0, 0.5], stillLabels: ['Colgado', 'Arriba'], props: ['floor', 'bar'], planted: ['near.hand', 'far.hand'], extra: [[160, -32]],
    cues: ['Empieza colgado con los brazos estirados.', 'Tira llevando los codos hacia abajo hasta pasar la barbilla.', 'Baja despacio, sin dejarte caer ni balancearte.'],
  },
  sideplank: {
    title: 'Plancha lateral', seconds: 4, pose: sidePlank, still: [0, 0.5], stillLabels: ['Suelta el aire', 'Coge aire'], props: ['mat'], planted: ['near.hand', 'near.ankle'],
    cues: ['Mano (o codo) justo debajo del hombro.', 'Cuerpo en línea recta: la cadera no se hunde.', 'Aprieta el abdomen y respira con calma.'],
  },
  superman: {
    title: 'Superman', seconds: 3.6, pose: superman, still: [0, 0.48], stillLabels: ['Tumbado', 'Arriba'], props: ['mat'], planted: [],
    cues: ['Boca abajo, brazos estirados por delante.', 'Sube a la vez pecho, brazos y piernas, sin tirones.', 'Aguanta un segundo arriba mirando al suelo y baja.'],
  },
  jumprope: {
    title: 'Comba', seconds: 0.8, pose: jumpRope, still: [0, 0.5], stillLabels: ['Apoyo', 'Salto'], props: ['floor', 'rope'], planted: [], extra: [[128, -8], [42, 80], [214, 80]],
    cues: ['Saltos cortos, lo justo para que pase la cuerda.', 'Gira la comba con las muñecas, codos pegados.', 'Cae sobre la punta de los pies, rodillas sueltas.'],
  },
  highknees: {
    title: 'Rodillas arriba (ejemplo de intervalo)', seconds: 0.9, pose: highKnees, still: [0.25, 0.75], stillLabels: ['Una rodilla', 'La otra'], props: ['floor'], planted: [],
    cues: ['HIIT alterna tramos a tope con descansos cortos.', 'Ejemplo: rodillas a la altura de la cadera, a ritmo vivo.', 'Brazos al compás y tronco erguido.'],
  },
  boxing: {
    title: 'Jab y cross', seconds: 2, pose: boxing, still: [0.19, 0.67], stillLabels: ['Jab', 'Cross'], props: ['floor', 'gloves'], planted: ['far.ankle'],
    cues: ['Guardia alta: puños junto a la barbilla, codos cerrados.', 'El jab sale recto y vuelve a la guardia.', 'El cross nace del giro de la cadera y del pie de atrás.'],
  },
} satisfies Record<string, Move>;

/** Todos los movimientos, por su clave de animación (`MOVE_ANIMATIONS` en shared; un test exige que coincidan). */
export const MOVES = { ...FIRST_MOVES, ...STRENGTH_MOVES, ...MOBILITY_MOVES } as Record<MoveAnimationId, Move>;

/**
 * El movimiento de una clave de animación, o null si no hay (también si la API manda una clave ya retirada: remo,
 * puente y abdominal se quitaron por no quedar creíbles; esos ejercicios enseñan solo sus músculos).
 */
export const moveFor = (id: string | null | undefined): Move | null => (id && Object.hasOwn(MOVES, id) ? MOVES[id as MoveAnimationId] : null);

/**
 * Encuadre de un movimiento: la caja mínima (con margen para el grosor de la figura) que contiene todo el ciclo y el
 * suelo, ampliada a la proporción 4:3 del marco. Así la figura llena el cuadro en vez de flotar en un lienzo fijo.
 */
export function moveViewBox(move: Move, pad = 15): { x: number; y: number; width: number; height: number } {
  let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity;
  const fixed: P[] = [...(move.extra ?? []), ...(move.lines ?? []).flatMap((l): P[] => [[l[0], l[1]], [l[2], l[3]]]), ...(move.dots ?? []).flatMap((d): P[] => [[d[0] - d[2], d[1] - d[2]], [d[0] + d[2], d[1]]])];
  for (const [x, y] of fixed) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); }
  for (let i = 0; i < 48; i++) {
    const p = move.pose(i / 48);
    for (const [x, y] of [p.hip, p.waist, p.shoulder, p.head, ...[p.near, p.far].flatMap((l) => [l.elbow, l.hand, l.knee, l.ankle, l.toe])]) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y);
    }
  }
  const bottom = STAGE.floor + 10;
  let width = x1 - x0 + pad * 2;
  let height = bottom - (y0 - pad);
  if (width / height < 4 / 3) width = (height * 4) / 3; else height = (width * 3) / 4;
  const r = (n: number) => Math.round(n * 10) / 10;
  return { x: r((x0 + x1) / 2 - width / 2), y: r(bottom - height), width: r(width), height: r(height) };
}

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
