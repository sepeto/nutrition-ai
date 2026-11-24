// Frenos de cantidades: reglas fijas sobre gramos por persona (sin base de datos).
import { describe, expect, it } from 'vitest';
import { portionWarnings } from '../src/portions';

describe('portionWarnings', () => {
  it('avisa con la sartén de verduras de 490 g que en realidad eran ~140 g', () => {
    const w = portionWarnings([
      { name: 'Champiñones', grams: 150 }, { name: 'Pimiento rojo', grams: 60 }, { name: 'Pimiento verde', grams: 60 },
      { name: 'Zanahoria', grams: 80 }, { name: 'Cebolla', grams: 40 }, { name: 'Calabacín', grams: 70 }, { name: 'Brócoli', grams: 30 },
      { name: 'Aceite de oliva', grams: 8 },
    ]);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('490 g');
  });

  it('no avisa con un plato normal', () => {
    expect(portionWarnings([{ name: 'Arroz blanco cocido', grams: 200 }, { name: 'Pechuga de pollo a la plancha', grams: 150 }, { name: 'Aceite de oliva', grams: 10 }, { name: 'Tomate', grams: 120 }])).toEqual([]);
  });

  it('avisa de grasa añadida excesiva, raciones enormes y platos muy grandes', () => {
    const w = portionWarnings([{ name: 'Aceite de oliva', grams: 60 }, { name: 'Pasta cocida', grams: 500 }, { name: 'Ternera', grams: 420 }]);
    expect(w.join(' ')).toMatch(/grasa añadida/);
    expect(w.join(' ')).toMatch(/Pasta cocida: 500 g/);
    expect(w.join(' ')).toMatch(/980 g/);
  });

  it('no confunde palabras cortas: cola no es col', () => {
    expect(portionWarnings([{ name: 'Coca cola', grams: 330 }, { name: 'Col', grams: 50 }])).toEqual([]);
  });
});
