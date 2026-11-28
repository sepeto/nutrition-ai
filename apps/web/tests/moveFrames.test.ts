// Animaciones de movimientos: cada postura respeta la longitud de los huesos (nada se estira ni se parte), lo que
// está apoyado no resbala, la figura no se sale del lienzo, el ciclo cierra y cada animación del contrato existe.
import { describe, expect, it } from 'vitest';
import { MOVE_ANIMATIONS, animationFor } from '@nutrition/shared';
import { BONES, MOVES, SAMPLES, STAGE, dist, ik, moveFor, moveViewBox, sampleFrames, type P, type Pose } from '../lib/moveFrames';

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
        expect(y).toBeLessThanOrEqual(STAGE.floor + 0.5);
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
    expect(animationFor('  SENTADILLAS ')).toBe('squat');
    expect(animationFor('Curl de bíceps con mancuernas')).toBe('curl');
    expect(animationFor('Yoga')).toBeNull();
    expect(animationFor('Press de banca')).toBeNull();
  });

  it('las animaciones retiradas (dominada, remo, puente y abdominal) ya no existen: esos ejercicios enseñan solo músculos', () => {
    for (const name of ['Dominadas', 'Remo con mancuerna', 'Puente de glúteo', 'Abdominales']) expect(animationFor(name), name).toBeNull();
    // La API puede seguir mandando una clave antigua hasta reiniciarse: la web no debe romperse.
    for (const id of ['pullup', 'row', 'bridge', 'crunch', 'toString', '', null, undefined]) expect(moveFor(id)).toBeNull();
    expect(moveFor('pushup')).toBe(MOVES.pushup);
    expect(Object.keys(MOVES)).toHaveLength(7);
  });

  // Ángulo interior en `b` (grados): 180 = los tres puntos en línea.
  const angle = (a: P, b: P, c: P) => {
    const v1 = [a[0] - b[0], a[1] - b[1]] as const; const v2 = [c[0] - b[0], c[1] - b[1]] as const;
    return (Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2))))) * 180) / Math.PI;
  };

  it('flexión: rodilla, cadera y cintura a 180° durante todo el ciclo (cuerpo en línea)', () => {
    for (const t of steps) {
      const p = MOVES.pushup.pose(t);
      expect(angle(p.near.ankle, p.near.knee, p.hip), `rodilla en t=${t}`).toBeGreaterThan(179);
      expect(angle(p.near.knee, p.hip, p.waist), `cadera en t=${t}`).toBeGreaterThan(179);
      expect(angle(p.hip, p.waist, p.shoulder), `cintura en t=${t}`).toBeGreaterThan(179);
    }
  });

  it('sentadilla: empieza de pie con la pierna estirada del todo y abajo dobla la rodilla', () => {
    const top = MOVES.squat.pose(0);
    expect(angle(top.near.ankle, top.near.knee, top.hip)).toBeGreaterThan(178);
    const bottom = MOVES.squat.pose(0.5);
    expect(angle(bottom.near.ankle, bottom.near.knee, bottom.hip)).toBeLessThan(100);
  });

  it.each(Object.entries(MOVES))('%s: el encuadre contiene todo el ciclo, es 4:3 y aprovecha el marco', (_id, move) => {
    const box = moveViewBox(move);
    expect(box.width / box.height).toBeCloseTo(4 / 3, 1);
    for (const t of steps) for (const [x, y] of points(move.pose(t))) {
      expect(x).toBeGreaterThan(box.x + 9);
      expect(x).toBeLessThan(box.x + box.width - 9);
      expect(y).toBeGreaterThan(box.y + 9);
    }
    expect(box.y + box.height).toBeGreaterThan(STAGE.floor + 4);
    expect(box.width).toBeLessThanOrEqual(STAGE.width);
  });
});
