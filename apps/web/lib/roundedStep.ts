// Curva «escalón redondeado» para las áreas acumuladas del Dashboard (Recharts acepta en `type` una curva de d3-shape).
// Es un `stepAfter` (horizontal hasta la x del punto nuevo y salto vertical) con las dos esquinas del salto
// suavizadas por curvas cuadráticas: se ve dónde empieza cada escalón sin que parezca que se comió poco a poco.
// Sirve para líneas y para áreas apiladas: d3 dibuja la base de cada banda al revés y aquí se respeta.

/** Lo mínimo que usa la curva del contexto que le pasa d3 (un `Path` de d3-path o un canvas). */
export interface PathSink {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  closePath(): void;
}

type Point = [number, number];
/** Tramo que acaba en (x, y); con `c` es una cuadrática con ese punto de control, sin él una recta. */
interface Segment {
  x: number;
  y: number;
  c?: Point;
}

/**
 * Tramos del escalón de izquierda a derecha (puntos ordenados por x creciente). El radio va en píxeles y se limita
 * a la mitad del tramo horizontal de cada lado y a la mitad de la altura del salto.
 */
export function roundedStepSegments(points: Point[], radius: number): Segment[] {
  const segs: Segment[] = [];
  for (let i = 1; i < points.length; i++) {
    const [xp, yp] = points[i - 1]!;
    const [x, y] = points[i]!;
    const dy = y - yp;
    if (dy === 0) {
      segs.push({ x, y });
      continue;
    }
    const next = points[i + 1];
    const rl = Math.max(0, Math.min(radius, (x - xp) / 2));
    const rr = next ? Math.max(0, Math.min(radius, (next[0] - x) / 2)) : 0;
    const ry = Math.min(radius, Math.abs(dy) / 2);
    const s = Math.sign(dy);
    segs.push(
      { x: x - rl, y: yp },
      { x, y: yp + s * ry, c: [x, yp] },
      { x, y: y - s * ry },
      { x: x + rr, y, c: [x, y] },
    );
  }
  return segs;
}

/** Dibuja los puntos en `ctx`; si vienen de derecha a izquierda (base de un área), recorre el mismo escalón al revés. */
export function drawRoundedStep(ctx: PathSink, points: Point[], radius: number, move: boolean) {
  if (!points.length) return;
  const reversed = points.length > 1 && points[0]![0] > points.at(-1)![0];
  const forward = reversed ? [...points].reverse() : points;
  const segs = roundedStepSegments(forward, radius);
  const nodes: Point[] = [forward[0]!, ...segs.map((s): Point => [s.x, s.y])];
  const begin = (p: Point) => (move ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]));
  const to = (p: Point, c?: Point) => (c ? ctx.quadraticCurveTo(c[0], c[1], p[0], p[1]) : ctx.lineTo(p[0], p[1]));
  if (!reversed) {
    begin(nodes[0]!);
    segs.forEach((s, j) => to(nodes[j + 1]!, s.c));
  } else {
    begin(nodes.at(-1)!);
    for (let j = segs.length - 1; j >= 0; j--) to(nodes[j]!, segs[j]!.c);
  }
}

/** Generador con la interfaz de curva de d3-shape (lineStart/point/lineEnd y areaStart/areaEnd). */
class RoundedStepCurve {
  private line = NaN;
  private points: Point[] = [];
  constructor(private ctx: PathSink, private radius: number) {}
  areaStart() { this.line = 0; }
  areaEnd() { this.line = NaN; }
  lineStart() { this.points = []; }
  point(x: number, y: number) { this.points.push([+x, +y]); }
  lineEnd() {
    // Igual que las curvas de d3: la primera línea de un área empieza con moveTo; la base sigue con lineTo y cierra.
    drawRoundedStep(this.ctx, this.points, this.radius, !this.line);
    if (this.line || (this.line !== 0 && this.points.length === 1)) this.ctx.closePath();
    this.line = 1 - this.line;
  }
}

/** Fábrica de curva para `<Area type={roundedStep(12)} />`. */
export const roundedStep = (radius = 12) => (ctx: PathSink) => new RoundedStepCurve(ctx, radius);
