// El paso de las posturas planas a 3D (lib/move3d/lift.ts): no pierde el dibujo original, separa los dos lados del
// cuerpo según desde dónde está dibujado cada movimiento y no deja huesos de longitud imposible.
import { describe, expect, it } from 'vitest';
import { MOVE_ANIMATIONS } from '@nutrition/shared';
import { MOVES } from '../lib/moveFrames';
import { BONES, STAGE } from '../lib/moveKit';
import { FLAT_VIEW_IDS, FRONT_VIEW_IDS, HALF, frontOf, len, liftPose, moveBounds, sub, viewOf } from '../lib/move3d/lift';

const ids = Object.keys(MOVES);

describe('vista de cada movimiento', () => {
  it('las listas de «de frente» y «tumbado de lado» solo nombran movimientos que existen, sin repetir', () => {
    for (const id of [...FRONT_VIEW_IDS, ...FLAT_VIEW_IDS]) expect(MOVE_ANIMATIONS).toContain(id);
    expect(FRONT_VIEW_IDS.filter((id) => FLAT_VIEW_IDS.includes(id))).toEqual([]);
  });
  it('lo que no está en ninguna lista es de perfil', () => {
    expect(viewOf('squat')).toBe('side');
    expect(viewOf('lateralraise')).toBe('front');
    expect(viewOf('clam')).toBe('flat');
    expect(viewOf('no-existe')).toBe('side');
  });
  it('todo movimiento con los pies abiertos a los lados (dibujado de frente) está en la lista de frente', () => {
    // Las piernas «de frente» se dibujan con una punta a cada lado; de perfil solo pasa en dos zancadas con el pie de atrás girado.
    const SIDE_WITH_SPLIT_FEET = ['bulgarian', 'hipflexor'];
    for (const id of ids) {
      const split = [0, 0.25, 0.5, 0.75].filter((p) => { const q = MOVES[id as keyof typeof MOVES].pose(p); return q.near.toe[0] - q.near.ankle[0] > 4 && q.far.toe[0] - q.far.ankle[0] < -4; }).length >= 3;
      if (split && !SIDE_WITH_SPLIT_FEET.includes(id)) expect(viewOf(id), id).toBe('front');
    }
  });
});

describe('liftPose', () => {
  it('visto de frente (sin girar) es el dibujo plano: X e Y de tronco y cabeza no cambian', () => {
    for (const id of ids) {
      const flat = MOVES[id as keyof typeof MOVES].pose(0.3);
      const p = liftPose(flat, viewOf(id));
      expect(p.hip[0], id).toBeCloseTo(flat.hip[0] - STAGE.width / 2);
      expect(p.head[1], id).toBeCloseTo(STAGE.floor - flat.head[1]);
      expect(p.hip[2]).toBe(0);
    }
  });
  it('de perfil separa los lados en profundidad y conserva la longitud de cada hueso', () => {
    const p = liftPose(MOVES.squat.pose(0.4), 'side');
    expect(p.arms.near.shoulder[2]).toBe(HALF.shoulder);
    expect(p.arms.far.shoulder[2]).toBe(-HALF.shoulder);
    expect(p.legs.near.knee[2]).toBe(HALF.knee);
    expect(p.legs.far.ankle[2]).toBe(-HALF.foot);
    expect(len(sub(p.legs.near.knee, p.legs.near.hip))).toBeCloseTo(BONES.thigh, 0);
    expect(len(sub(p.arms.far.elbow, p.arms.far.shoulder))).toBeCloseTo(BONES.upperArm, 0);
  });
  it('de frente ensancha hombros y caderas sin sacar nada del plano, salvo las puntas de los pies, que miran al frente', () => {
    const p = liftPose(MOVES.lateralraise.pose(0.5), 'front');
    expect(p.arms.near.shoulder[0] - p.arms.far.shoulder[0]).toBeCloseTo(2 * HALF.shoulder);
    expect(p.arms.near.hand[2]).toBe(0);
    expect(len(sub(p.arms.near.elbow, p.arms.near.shoulder))).toBeCloseTo(BONES.upperArm, 0);
    expect(p.legs.near.toe[2]).toBeGreaterThan(0);
    expect(p.legs.near.toe[0]).toBeCloseTo(p.legs.near.ankle[0]);
  });
  it('tumbado de lado no separa nada', () => {
    const p = liftPose(MOVES.clam.pose(0.5), 'flat');
    for (const pt of [p.arms.near.hand, p.arms.far.elbow, p.legs.near.knee, p.legs.far.toe]) expect(pt[2]).toBe(0);
  });
  it('ningún punto de ningún movimiento sale con valores no numéricos ni bajo el suelo', () => {
    for (const id of ids) {
      const b = moveBounds(MOVES[id as keyof typeof MOVES], viewOf(id));
      for (const n of [...b.min, ...b.max]) expect(Number.isFinite(n), id).toBe(true);
      expect(b.max[1], id).toBeGreaterThan(20);
    }
  });
});

describe('frontOf', () => {
  it('de perfil, la cara delantera de un brazo que cuelga mira hacia delante (+X) y la del tronco sale por la espalda', () => {
    expect(frontOf([0, 50, 0], [0, 25, 0], 'side')[0]).toBeCloseTo(1);
    expect(frontOf([0, 50, 0], [0, 75, 0], 'side', true)[0]).toBeCloseTo(-1);
  });
  it('de frente, la cara delantera mira a quien lo ve y la espalda al otro lado', () => {
    expect(frontOf([0, 50, 0], [0, 25, 0], 'front')).toEqual([0, 0, 1]);
    expect(frontOf([0, 50, 0], [0, 75, 0], 'front', true)).toEqual([0, 0, -1]);
  });
});
