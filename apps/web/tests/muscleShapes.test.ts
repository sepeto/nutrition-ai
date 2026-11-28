// Mapa muscular: todos los músculos de la lista cerrada tienen dibujo (de frente o de espaldas) y todos los trazados
// caben en la mitad izquierda del lienzo, que es la que se refleja.
import { describe, expect, it } from 'vitest';
import { MUSCLES } from '@nutrition/shared';
import { BACK, FRONT, HALF_BODY, MAP_HEIGHT, MAP_WIDTH } from '../lib/muscleShapes';

describe('trazados del mapa muscular', () => {
  it('cada músculo de la lista cerrada se puede pintar y tocar', () => {
    const drawn = new Set([...FRONT, ...BACK].map((p) => p.muscle));
    expect(MUSCLES.filter((m) => !drawn.has(m))).toEqual([]);
    expect(FRONT.map((p) => p.muscle)).toEqual(expect.arrayContaining(['pecho', 'hombros', 'biceps', 'antebrazos', 'abdominales', 'cuadriceps', 'gemelos']));
    expect(BACK.map((p) => p.muscle)).toEqual(expect.arrayContaining(['trapecio', 'dorsales', 'triceps', 'lumbares', 'gluteos', 'isquios', 'gemelos']));
  });

  it('todo cabe en la mitad izquierda del lienzo y los trazados están cerrados', () => {
    for (const d of [...HALF_BODY, ...[...FRONT, ...BACK].map((p) => p.d)]) {
      expect(d.trim().endsWith('Z')).toBe(true);
      const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
      for (let i = 0; i < nums.length; i += 2) {
        expect(nums[i]!).toBeGreaterThanOrEqual(0);
        expect(nums[i]!).toBeLessThanOrEqual(MAP_WIDTH / 2);
        expect(nums[i + 1]!).toBeGreaterThanOrEqual(0);
        expect(nums[i + 1]!).toBeLessThanOrEqual(MAP_HEIGHT);
      }
    }
  });
});
