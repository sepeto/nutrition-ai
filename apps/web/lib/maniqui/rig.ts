// Maniquí articulado: de una postura plana (lib/moveKit, la misma del dibujo y del monigote 3D) a la matriz de cada
// pieza rígida. Usa solo las matemáticas de three (sin WebGL ni DOM), así que tiene tests. Vale para los movimientos
// dibujados de perfil: la figura queda mirando a +X y su lado derecho (`near`) hacia quien mira (+Z).
import { Matrix4, Vector3 } from 'three';
import { PULL_BAR, STAGE, type Move, type P, type Pose } from '../moveKit';
import { METERS_PER_UNIT as K, PIECE_IDS, REST, SIDES, type PieceId, type V3 } from './pieces';

const v3 = (p: V3, sign = 1) => new Vector3(p[0] * sign, p[1], p[2]);
/** Punto del dibujo plano → mundo, en metros (el dibujo queda en el plano Z = 0). */
export const toWorld = (p: P) => new Vector3((p[0] - STAGE.width / 2) * K, (STAGE.floor - p[1]) * K, 0);
/** Perpendicular al hueso dentro del plano del dibujo: la cara delantera de un miembro (la misma cuenta que el monigote). */
const perp = (d: Vector3) => new Vector3(-d.y, d.x, 0);

interface Bone { id: PieceId; from: Vector3; length: number; restInv: Matrix4 }

/** Base ortonormal con Y a lo largo del hueso y Z hacia su cara delantera; `stretch` alarga solo a lo largo. */
function frame(dir: Vector3, front: Vector3, stretch: number, out: Matrix4): Matrix4 {
  const y = dir.clone().normalize();
  const z = front.clone().addScaledVector(y, -front.dot(y));
  if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(y, -y.z);
  if (z.lengthSq() < 1e-8) z.set(1, 0, 0);
  z.normalize();
  const x = new Vector3().crossVectors(y, z);
  return out.makeBasis(x, y.multiplyScalar(stretch), z);
}

/**
 * ¿Tiene las manos apoyadas o agarradas? Entonces los brazos y el tronco siguen la postura al milímetro. Pocos
 * movimientos lo declaran (`planted`), así que se deduce del dibujo: la mano no se mueve en todo el ciclo y, o bien el
 * hombro sí (el cuerpo sube y baja sobre ella: flexiones, dominadas, fondos), o bien está en el suelo o en la barra.
 */
export function handsPlanted(move: Move): boolean {
  if (move.planted.some((p) => p.endsWith('.hand'))) return true;
  const poses = Array.from({ length: 12 }, (_, i) => move.pose(i / 12));
  const span = (pick: (s: Pose) => P) => {
    const pts = poses.map(pick);
    return Math.max(...pts.map((a) => Math.hypot(a[0] - pts[0]![0], a[1] - pts[0]![1])));
  };
  if (span((s) => s.near.hand) > 2) return false;
  const hand = poses[0]!.near.hand;
  const onFloor = STAGE.floor - hand[1] < 9;
  const onBar = move.props.includes('bar') && Math.hypot(hand[0] - PULL_BAR[0], hand[1] - PULL_BAR[1]) < 12;
  return onFloor || onBar || span((s) => s.shoulder) > 4;
}

export interface Rig {
  /** Matriz de cada pieza (de reposo a mundo), actualizada por `apply`. */
  matrices: Record<PieceId, Matrix4>;
  /** Centro de cada palma (izquierda, derecha) y hacia dónde queda «fuera» de cada brazo: para el atrezo. */
  palms: [Vector3, Vector3];
  outs: [Vector3, Vector3];
  /** Puntos extremos de la figura en la última postura (para encuadrar la cámara). */
  reach: Vector3[];
  apply(pose: Pose, exact: boolean): void;
}

export function createRig(): Rig {
  const matrices = Object.fromEntries(PIECE_IDS.map((id) => [id, new Matrix4()])) as Record<PieceId, Matrix4>;
  const tmp = new Matrix4();
  const bone = (id: PieceId, from: Vector3, to: Vector3, ref = new Vector3(0, 0, 1)): Bone => {
    const dir = to.clone().sub(from);
    return { id, from, length: dir.length(), restInv: frame(dir, ref, 1, new Matrix4()).transpose().multiply(new Matrix4().makeTranslation(-from.x, -from.y, -from.z)) };
  };
  const place = (b: Bone, at: Vector3, dir: Vector3, front: Vector3, stretch = 1) => {
    frame(dir, front, stretch, tmp).setPosition(at);
    matrices[b.id].multiplyMatrices(tmp, b.restInv);
  };
  const pelvis = bone('pelvis', v3(REST.hip0), v3(REST.waist));
  const chest = bone('chest', v3(REST.waist), v3(REST.chest));
  const head = bone('head', v3(REST.chest), v3(REST.head));
  const limbs = SIDES.map((s) => ({
    ...s,
    upperArm: bone(`upperArm${s.key}`, v3(REST.shoulder, s.sign), v3(REST.elbow, s.sign)),
    forearm: bone(`forearm${s.key}`, v3(REST.elbow, s.sign), v3(REST.palm, s.sign)),
    thigh: bone(`thigh${s.key}`, v3(REST.hip, s.sign), v3(REST.knee, s.sign)),
    shin: bone(`shin${s.key}`, v3(REST.knee, s.sign), v3(REST.ankle, s.sign)),
    // El pie apunta hacia delante y su «cara delantera» es el empeine.
    foot: bone(`foot${s.key}`, v3(REST.ankle, s.sign), v3(REST.ankle, s.sign).add(new Vector3(0, 0, 0.2)), new Vector3(0, 1, 0)),
  }));
  const palms: [Vector3, Vector3] = [new Vector3(), new Vector3()];
  const outs: [Vector3, Vector3] = [new Vector3(), new Vector3()];
  const reach: Vector3[] = [];

  function apply(s: Pose, exact: boolean) {
    const hip = toWorld(s.hip);
    const waist = toWorld(s.waist);
    const top = toWorld(s.shoulder);
    const low = waist.clone().sub(hip);
    const up = top.clone().sub(waist);
    const dHead = toWorld(s.head).sub(top).normalize();
    // En el tronco, la perpendicular del dibujo da la espalda: la cara delantera es la contraria.
    // Normal: cada tramo conserva su largo anatómico. Con las manos apoyadas: se ajusta al dibujo, para que el hombro
    // caiga donde el dibujo lo puso y la mano llegue a su apoyo.
    place(pelvis, hip, low, perp(low).negate(), exact ? low.length() / pelvis.length : 1);
    const waistAt = exact ? waist : hip.clone().addScaledVector(low.clone().normalize(), pelvis.length);
    place(chest, waistAt, up, perp(up).negate(), exact ? up.length() / chest.length : 1);
    const chestAt = exact ? top : waistAt.clone().addScaledVector(up.clone().normalize(), chest.length);
    place(head, chestAt, dHead, perp(dHead).negate());
    reach.length = 0;
    reach.push(hip, chestAt.clone().addScaledVector(dHead, 0.36));
    limbs.forEach((L, i) => {
      const limb = s[L.limb];
      const shoulder = v3(REST.shoulder, L.sign).applyMatrix4(matrices.chest);
      const out = shoulder.clone().sub(v3([0, REST.shoulder[1], REST.shoulder[2]]).applyMatrix4(matrices.chest)).normalize();
      let elbow: Vector3;
      if (exact) {
        // Codo y mano donde dice el dibujo, cada brazo en su lado: el hueso se encoge o estira lo justo.
        elbow = toWorld(limb.elbow).setZ(shoulder.z - L.sign * 0.02);
        const hand = toWorld(limb.hand).setZ(shoulder.z - L.sign * 0.03);
        const dU = elbow.clone().sub(shoulder);
        place(L.upperArm, shoulder, dU, perp(dU), dU.length() / L.upperArm.length);
        const dF = hand.clone().sub(elbow);
        place(L.forearm, elbow, dF, perp(dF), dF.length() / L.forearm.length);
        palms[i]!.copy(hand);
      } else {
        // La dirección de cada hueso sale del dibujo; el largo, de la anatomía (los brazos del dibujo son más cortos).
        // El brazo se abre un poco hacia fuera para no atravesar el dorsal.
        const dU = toWorld(limb.elbow).sub(top).normalize().addScaledVector(out, 0.1).normalize();
        place(L.upperArm, shoulder, dU, perp(dU));
        elbow = shoulder.clone().addScaledVector(dU, L.upperArm.length);
        const dF = toWorld(limb.hand).sub(toWorld(limb.elbow)).normalize().addScaledVector(out, 0.04).normalize();
        place(L.forearm, elbow, dF, perp(dF));
        palms[i]!.copy(elbow).addScaledVector(dF, L.forearm.length);
      }
      outs[i]!.copy(out);
      // Pierna: rodilla y tobillo van siempre donde dice el dibujo (los pies no resbalan).
      const hipJoint = v3(REST.hip, L.sign).applyMatrix4(matrices.pelvis);
      const knee = toWorld(limb.knee).setZ(-L.sign * REST.knee[0]);
      const ankle = toWorld(limb.ankle).setZ(-L.sign * REST.ankle[0]);
      const dT = knee.clone().sub(hipJoint);
      place(L.thigh, hipJoint, dT, perp(dT), dT.length() / L.thigh.length);
      const dS = ankle.clone().sub(knee);
      place(L.shin, knee, dS, perp(dS), dS.length() / L.shin.length);
      const dF = toWorld(limb.toe).sub(toWorld(limb.ankle)).normalize();
      place(L.foot, ankle, dF, perp(dF));
      reach.push(knee, ankle, elbow, palms[i]!.clone(), ankle.clone().addScaledVector(dF, 0.25));
    });
  }
  return { matrices, palms, outs, reach, apply };
}
