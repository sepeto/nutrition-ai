// Razonamiento adaptable: el código decide cuánto piensa el orquestador según el tipo de mensaje.
import { describe, expect, it } from 'vitest';
import { buildVisionPrompt, planTurn } from '../src/chatTurn';

describe('plan del turno', () => {
  it('fotos, correcciones, coach y mensajes largos piensan más', () => {
    expect(planTurn('', 1)).toMatchObject({ kind: 'photo', effort: 'medium' });
    expect(planTurn('eran 150 g de arroz', 0)).toMatchObject({ kind: 'correction', effort: 'medium' });
    expect(planTurn('¿cómo voy hoy?', 0)).toMatchObject({ kind: 'coach', effort: 'medium' });
    expect(planTurn('desayuno café con leche, tostada con aceite, zumo de naranja, luego un plátano y después yogur', 0)).toMatchObject({ kind: 'multi' });
  });
  it('lo sencillo va en bajo y con menos vueltas', () => {
    expect(planTurn('1 plátano', 0)).toEqual({ kind: 'simple', effort: 'low', maxTurns: 10 });
  });
});

describe('prompt de food-vision', () => {
  it('lleva la foto y el texto del mismo mensaje como especificación', () => {
    const p = buildVisionPrompt({ userId: 'u', text: 'con medio sobre de ketchup', photos: [{ key: 'k', absPath: '/f/a.jpg' }], history: [] }, 'Europe/Madrid');
    expect(p).toContain('/f/a.jpg');
    expect(p).toContain('con medio sobre de ketchup');
    expect(p).toMatch(/La foto manda/);
  });
});
