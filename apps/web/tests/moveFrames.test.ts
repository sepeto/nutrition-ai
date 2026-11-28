// Animaciones de movimientos: cada postura respeta la longitud de los huesos (nada se estira ni se parte), lo que
// está apoyado no resbala, la figura no se sale del lienzo, el ciclo cierra y cada animación del contrato existe.
import { describe, expect, it } from 'vitest';
import { MOVE_ANIMATIONS, animationFor } from '@nutrition/shared';
import { BONES, MOVES, SAMPLES, STAGE, dist, ik, sampleFrames, type P, type Pose } from '../lib/moveFrames';

const steps = Array.from({ length: 48 }, (_, i) => i / 48);
const bones = (p: Pose): [string, number, number][] => [
  ['tronco bajo', dist(p.hip, p.waist), BONES.lowTorso], ['tronco alto', dist(p.waist, p.shoulder), BONES.upTorso], ['cuello', dist(p.shoulder, p.head), BONES.neck],
  ...(['near', 'far'] as const).flatMap((s): [string, number, number][] => [
    [`${s} brazo`, dist(p.shoulder, p[s].elbow), BONES.upperArm], [`${s} antebrazo`, dist(p[s].elbow, p[s].hand), BONES.forearm],
    [`${s} muslo`, dist(p.hip, p[s].knee), BONES.thigh], [`${s} pierna`, dist(p[s].knee, p[s].ankle), BONES.shin], [`${s} pie`, dist(p[s].ankle, p[s].toe), BONES.foot],
  ]),
];
const points = (p: Pose): P[] => [p.hip, p.waist, p.shoulder, p.head, ...(['near', 'far'] as const).flatMap((s) => [p[s].elbow, p[s].hand, p[s].knee, p[s].ankle, p[s].toe])];

describe('animaciones de movimientos', () => {
  it('hay una por cada clave del contrato, con 2-3 indicaciones cortas', () => {
    expect(Object.keys(MOVES).sort()).toEqual([...MOVE_ANIMATIONS].sort());
    for (const m of Object.values(MOVES)) {
      expect(m.cues.length).toBeGreaterThanOrEqual(2);
      expect(m.cues.length).toBeLessThanOrEqual(3);
      for (const c of m.cues) expect(c.length).toBeLessThanOrEqual(90);
    }
  });

  it.each(Object.entries(MOVES))('%s: huesos de longitud fija, dentro del lienzo y sin atravesar el suelo', (_id, move) => {
    for (const t of steps) {
      const pose = move.pose(t);
      for (const [name, got, want] of bones(pose)) expect(Math.abs(got - want), `${name} en t=${t}`).toBeLessThan(0.75);
      for (const [x, y] of points(pose)) {
        expect(x).toBeGreaterThan(8);
        expect(x).toBeLessThan(STAGE.width - 8);
        expect(y).toBeGreaterThan(8);
        expect(y).toBeLessThanOrEqual(move.props.includes('bar') ? STAGE.height - 6 : STAGE.floor + 0.5);
      }
    }
  });

  it.each(Object.entries(MOVES))('%s: lo apoyado no resbala y el ciclo cierra', (_id, move) => {
    const at = (pose: Pose, key: string): P => { const [side, joint] = key.split('.') as ['near' | 'far', 'hand' | 'ankle']; return pose[side][joint]; };
    const start = move.pose(0);
    for (const key of move.planted) for (const t of steps) expect(dist(at(move.pose(t), key), at(start, key)), `${key} en t=${t}`).toBeLessThan(0.6);
    const frames = sampleFrames(move);
    expect(frames).toHaveLength(SAMPLES + 1);
    expect(frames[SAMPLES]).toEqual(frames[0]);
    // Ningún hueso gira más de 60° entre dos fotogramas seguidos (sería un latigazo o una vuelta entera).
    for (let i = 1; i < frames.length; i++) {
      for (const side of ['near', 'far'] as const) for (const b of ['upperArm', 'forearm', 'thigh', 'shin', 'foot'] as const) expect(Math.abs(frames[i]![side][b] - frames[i - 1]![side][b])).toBeLessThan(60);
    }
  });

  it('cinemática inversa: respeta los huesos, dobla hacia donde se pide y se estira si no llega', () => {
    const r = ik([0, 0], [30, 0], 25, 23, [0, 1]);
    expect(dist([0, 0], r.mid)).toBeCloseTo(25);
    expect(dist(r.mid, r.end)).toBeCloseTo(23);
    expect(r.mid[1]).toBeGreaterThan(0);
    expect(ik([0, 0], [30, 0], 25, 23, [0, -1]).mid[1]).toBeLessThan(0);
    const far = ik([0, 0], [100, 0], 25, 23, [0, 1]);
    expect(far.end[0]).toBeCloseTo(48);
  });

  it('cada ejercicio del catálogo con animación apunta a una que existe', () => {
    expect(animationFor('Flexiones')).toBe('pushup');
    expect(animationFor('  puente de GLÚTEO ')).toBe('bridge');
    expect(animationFor('Curl de bíceps con mancuernas')).toBe('curl');
    expect(animationFor('Yoga')).toBeNull();
    expect(animationFor('Press de banca')).toBeNull();
  });
});
