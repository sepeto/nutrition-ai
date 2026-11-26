// Curva «escalón redondeado» de las gráficas acumuladas: forma del path, límites del radio y áreas apiladas.
import { area, line } from 'd3-shape';
import { describe, expect, it } from 'vitest';
import { drawRoundedStep, roundedStep, roundedStepSegments, type PathSink } from '../lib/roundedStep';

/** Contexto que apunta las órdenes en el mismo formato corto que un `d` de SVG. */
function recorder() {
  const cmds: string[] = [];
  const ctx: PathSink = {
    moveTo: (x, y) => cmds.push(`M${x},${y}`),
    lineTo: (x, y) => cmds.push(`L${x},${y}`),
    quadraticCurveTo: (cx, cy, x, y) => cmds.push(`Q${cx},${cy},${x},${y}`),
    closePath: () => cmds.push('Z'),
  };
  return { ctx, cmds };
}

describe('roundedStepSegments', () => {
  it('dibuja el salto en la x del punto nuevo con las dos esquinas redondeadas', () => {
    // y crece hacia abajo en SVG: de 190 a 150 es subir 40 px.
    const segs = roundedStepSegments([[0, 190], [100, 150], [200, 150]], 12);
    expect(segs).toEqual([
      { x: 88, y: 190 },
      { x: 100, y: 178, c: [100, 190] },
      { x: 100, y: 162 },
      { x: 112, y: 150, c: [100, 150] },
      { x: 200, y: 150 },
    ]);
  });

  it('limita el radio a la mitad de cada tramo horizontal y a la mitad del salto', () => {
    const segs = roundedStepSegments([[0, 100], [10, 94], [14, 94]], 12);
    // A la izquierda hay 10 px (radio 5), a la derecha 4 px (radio 2) y el salto es de 6 px (radio 3).
    expect(segs.slice(0, 4)).toEqual([
      { x: 5, y: 100 },
      { x: 10, y: 97, c: [10, 100] },
      { x: 10, y: 97 },
      { x: 12, y: 94, c: [10, 94] },
    ]);
  });

  it('el último escalón no se sale del último punto y sin salto es una recta', () => {
    const segs = roundedStepSegments([[0, 50], [40, 50], [80, 20]], 12);
    expect(segs[0]).toEqual({ x: 40, y: 50 });
    expect(segs.at(-1)).toEqual({ x: 80, y: 20, c: [80, 20] });
  });

  it('dos comidas a la misma hora no generan coordenadas raras', () => {
    const segs = roundedStepSegments([[0, 100], [50, 80], [50, 60], [90, 60]], 12);
    for (const s of segs) expect(Number.isFinite(s.x) && Number.isFinite(s.y)).toBe(true);
    expect(Math.max(...segs.map((s) => s.x))).toBe(90);
  });
});

describe('drawRoundedStep', () => {
  it('recorre al revés el mismo escalón cuando los puntos llegan de derecha a izquierda', () => {
    const pts: [number, number][] = [[0, 190], [100, 150], [200, 150]];
    const fw = recorder();
    drawRoundedStep(fw.ctx, pts, 12, true);
    const bw = recorder();
    drawRoundedStep(bw.ctx, [...pts].reverse(), 12, true);
    expect(fw.cmds[0]).toBe('M0,190');
    expect(bw.cmds[0]).toBe('M200,150');
    expect(bw.cmds.at(-1)).toBe('L0,190');
    // Las cuadráticas conservan su punto de control en los dos sentidos.
    expect(bw.cmds.filter((c) => c.startsWith('Q'))).toEqual(['Q100,150,100,162', 'Q100,190,88,190']);
  });
});

describe('roundedStep como curva de d3-shape', () => {
  it('sirve para una línea', () => {
    const d = line().curve(roundedStep(12) as never)([[0, 190], [100, 150], [200, 150]]);
    expect(d).toBe('M0,190L88,190Q100,190,100,178L100,162Q100,150,112,150L200,150');
  });

  it('sirve para una banda apilada: la base es el mismo escalón recorrido al revés y el área se cierra', () => {
    const rows = [{ x: 0, lo: 190, hi: 190 }, { x: 100, lo: 170, hi: 150 }, { x: 200, lo: 170, hi: 150 }];
    const d = area<(typeof rows)[number]>().x((r) => r.x).y0((r) => r.lo).y1((r) => r.hi).curve(roundedStep(12) as never)(rows)!;
    expect(d.startsWith('M0,190L88,190Q100,190,100,178')).toBe(true);
    expect(d).toContain('L200,170'); // empieza la base por la derecha
    expect(d).toContain('Q100,190,88,190'); // y deshace el escalón de la base en sentido contrario
    expect(d.endsWith('Z')).toBe(true);
    expect(d.match(/M/g)).toHaveLength(1);
  });
});
