// El maniquí articulado (lib/maniqui): el cuerpo detallado se reparte entero en piezas rígidas, y las posturas de
// perfil lo colocan sin números rotos, con los pies donde dice el dibujo y las manos apoyadas en su sitio.
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { MUSCLES } from '@nutrition/shared';
import { LOFTS, PATCHES } from '../lib/body3d/anatomy';
import { buildLoftMesh, buildPatch } from '../lib/body3d/mesh';
import { MOVES } from '../lib/moveFrames';
import { viewOf } from '../lib/move3d/lift';
import { METERS_PER_UNIT, PIECE_IDS, REST, buildPieces, pieceOf } from '../lib/maniqui/pieces';
import { createRig, handsPlanted, toWorld } from '../lib/maniqui/rig';

const sideMoves = Object.entries(MOVES).filter(([id]) => viewOf(id) === 'side');

describe('piezas del maniquí', () => {
  const { meshes, triangles } = buildPieces();
  it('no pierde ni duplica triángulos de la anatomía', () => {
    let expected = 0;
    for (const spec of LOFTS) expected += (buildLoftMesh(spec).indices.length / 3) * (spec.mirror ? 2 : 1);
    for (const spec of PATCHES) expected += (buildPatch(spec).indices.length / 3) * 2;
    expect(triangles).toBe(expected);
    expect(meshes.reduce((n, m) => n + m.indices.length / 3, 0)).toBe(expected);
  });
  it('las trece piezas tienen piel y sus índices son válidos', () => {
    for (const id of PIECE_IDS) expect(meshes.some((m) => m.piece === id && m.muscle === null), id).toBe(true);
    for (const m of meshes) expect(Math.max(...m.indices)).toBeLessThan(m.positions.length / 3);
  });
  it('cada músculo de la app tiene malla en alguna pieza', () => {
    for (const muscle of MUSCLES) expect(meshes.some((m) => m.muscle === muscle), muscle).toBe(true);
  });
  it('cada músculo de brazo y pierna va entero con su hueso', () => {
    const where = (muscle: string) => [...new Set(meshes.filter((m) => m.muscle === muscle).map((m) => m.piece.replace(/[LR]$/, '')))];
    expect(where('biceps')).toEqual(['upperArm']);
    expect(where('triceps')).toEqual(['upperArm']);
    expect(where('hombros')).toEqual(['upperArm']);
    expect(where('antebrazos')).toEqual(['forearm']);
    expect(where('cuadriceps')).toEqual(['thigh']);
    expect(where('isquios')).toEqual(['thigh']);
    expect(where('gemelos')).toEqual(['shin']);
    expect(where('gluteos')).toEqual(['pelvis']);
  });
  it('el corte del brazo y de la pierna cae en la articulación', () => {
    expect(pieceOf('brazo', 'L', [0.25, 1.3, 0])).toBe('upperArmL');
    expect(pieceOf('brazo', 'R', [-0.33, 0.95, 0.03])).toBe('forearmR');
    expect(pieceOf('brazo', 'L', [0.1, 1.45, 0])).toBe('chest');
    expect(pieceOf('pierna', 'L', [0.1, 0.7, 0])).toBe('thighL');
    expect(pieceOf('pierna', 'R', [-0.09, 0.3, 0])).toBe('shinR');
  });
});

describe('esqueleto del maniquí', () => {
  const rig = createRig();
  const PHASES = [0, 0.2, 0.5, 0.8];
  it('todos los movimientos de perfil dan matrices sin números rotos', () => {
    for (const [id, move] of sideMoves) {
      for (const p of PHASES) {
        rig.apply(move.pose(p), handsPlanted(move));
        for (const piece of PIECE_IDS) expect(rig.matrices[piece].elements.every(Number.isFinite), `${id} ${piece}`).toBe(true);
      }
    }
  });
  it('rodilla y tobillo quedan donde dice el dibujo (los pies no resbalan)', () => {
    for (const [id, move] of sideMoves) {
      for (const p of PHASES) {
        const pose = move.pose(p);
        rig.apply(pose, handsPlanted(move));
        const ankle = new Vector3(-REST.ankle[0], REST.ankle[1], REST.ankle[2]).applyMatrix4(rig.matrices.shinR);
        const want = toWorld(pose.near.ankle);
        expect(Math.hypot(ankle.x - want.x, ankle.y - want.y), id).toBeLessThan(0.002);
      }
    }
  });
  it('las piernas no se estiran ni encogen más de un 15 %', () => {
    for (const [id, move] of sideMoves) {
      const pose = move.pose(0.5);
      rig.apply(pose, handsPlanted(move));
      const knee = new Vector3(-REST.knee[0], REST.knee[1], REST.knee[2]).applyMatrix4(rig.matrices.shinR);
      const ankle = new Vector3(-REST.ankle[0], REST.ankle[1], REST.ankle[2]).applyMatrix4(rig.matrices.shinR);
      const rest = Math.hypot(REST.knee[0] - REST.ankle[0], REST.knee[1] - REST.ankle[1], REST.knee[2] - REST.ankle[2]);
      expect(Math.abs(knee.distanceTo(ankle) / rest - 1), id).toBeLessThan(0.15);
    }
  });
  it('con las manos apoyadas, la palma cae en el punto de apoyo del dibujo', () => {
    const planted = sideMoves.filter(([, move]) => handsPlanted(move));
    const names = planted.map(([id]) => id);
    for (const id of ['pushup', 'plank', 'pullup']) expect(names, id).toContain(id);
    for (const id of ['squat', 'curl', 'ohpress']) expect(names, id).not.toContain(id);
    for (const [id, move] of planted) {
      const pose = move.pose(0.5);
      rig.apply(pose, true);
      const want = toWorld(pose.near.hand);
      expect(Math.hypot(rig.palms[1].x - want.x, rig.palms[1].y - want.y), id).toBeLessThan(0.002);
    }
  });
  it('la escala del dibujo deja la figura de pie a la altura del cuerpo', () => {
    const pose = MOVES.squat.pose(0);
    rig.apply(pose, false);
    const top = Math.max(...rig.reach.map((q) => q.y));
    expect(top).toBeGreaterThan(1.6);
    expect(top).toBeLessThan(2.1);
    expect(METERS_PER_UNIT).toBeCloseTo(1.78 / 152, 3);
  });
});
