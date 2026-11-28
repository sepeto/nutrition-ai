// Dibujo de las partes: cada músculo que se divide tiene su esquema, cada una de sus partes se puede tocar y lleva su
// nombre, y todo cabe en el lienzo.
import { describe, expect, it } from 'vitest';
import { MUSCLE_PART_IDS, MUSCLE_PARTS, type MuscleId } from '@nutrition/shared';
import { PART_INFO, PART_SHAPES, PART_VIEW } from '../lib/partShapes';

describe('dibujo de las partes de un músculo', () => {
  it('cada músculo con partes tiene esquema, y cada parte un trazado cerrado con su nombre', () => {
    expect(Object.keys(PART_SHAPES).sort()).toEqual(Object.keys(MUSCLE_PARTS).sort());
    for (const [muscle, parts] of Object.entries(MUSCLE_PARTS)) {
      const view = PART_SHAPES[muscle as MuscleId]!;
      expect(view.note.length).toBeGreaterThan(5);
      expect([...new Set(view.shapes.map((s) => s.part))].sort()).toEqual([...parts].sort());
      for (const p of parts) expect(view.shapes.some((s) => s.part === p && s.label), p).toBe(true);
      for (const s of view.shapes) expect(s.d.trim().endsWith('Z'), s.part).toBe(true);
    }
  });

  it('las etiquetas caben en el lienzo', () => {
    for (const view of Object.values(PART_SHAPES)) {
      for (const s of view!.shapes) {
        if (!s.label) continue;
        expect(s.label[0]).toBeGreaterThan(20);
        expect(s.label[0]).toBeLessThan(PART_VIEW.width - 15);
        expect(s.label[1]).toBeGreaterThan(8);
        expect(s.label[1]).toBeLessThanOrEqual(PART_VIEW.height - 2);
      }
    }
  });
});

describe('detalle de cada parte', () => {
  it('todas las partes tienen su explicación', () => {
    for (const p of MUSCLE_PART_IDS) expect(PART_INFO[p].length).toBeGreaterThan(40);
  });
});
