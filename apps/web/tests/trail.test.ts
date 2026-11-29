// Geometría de la estela del cuerpo 3D (lib/body3d/trail.ts): la curva que recorre la flecha del músculo a la pastilla.
import { describe, expect, it } from 'vitest';
import { controlOf, curveAt, fall } from '../lib/body3d/trail';

describe('estela del músculo a la pastilla', () => {
  const from = { x: 120, y: 90 };
  const to = { x: 160, y: 340 };

  it('la curva empieza en el músculo y acaba en la pastilla', () => {
    const c = controlOf(from, to);
    expect(curveAt(from, c, to, 0)).toEqual(from);
    expect(curveAt(from, c, to, 1)).toEqual(to);
  });
  it('baja siempre: ningún tramo vuelve hacia arriba', () => {
    const c = controlOf(from, to);
    let y = from.y;
    for (let i = 1; i <= 20; i++) {
      const p = curveAt(from, c, to, i / 20);
      expect(p.y).toBeGreaterThanOrEqual(y);
      y = p.y;
    }
  });
  it('llega cayendo en vertical sobre la pastilla, venga de donde venga', () => {
    for (const x of [10, 120, 310]) {
      const o = { x, y: 60 };
      const c = controlOf(o, to);
      const end = curveAt(o, c, to, 1);
      const near = curveAt(o, c, to, 0.97);
      expect(Math.abs(end.x - near.x)).toBeLessThan(1);
      expect(end.y - near.y).toBeGreaterThan(3);
    }
  });
  it('la caída va de 0 a 1, despacio al principio y sin pasarse', () => {
    expect(fall(0)).toBe(0);
    expect(fall(1)).toBeCloseTo(1);
    expect(fall(0.25)).toBeLessThan(0.25);
    for (let i = 1; i <= 10; i++) expect(fall(i / 10)).toBeGreaterThan(fall((i - 1) / 10));
  });
});
