// Cuerpo 3D: lo que se puede comprobar sin WebGL — rampa de color por nivel, límites y encuadres de cámara, toque
// frente a arrastre, textos accesibles, y que la anatomía generada cubre los 13 músculos sin pasarse de triángulos.
import { describe, expect, it } from 'vitest';
import { MUSCLES, MUSCLE_LABEL } from '@nutrition/shared';
import { LOFTS, PATCHES } from '../lib/body3d/anatomy';
import {
  ariaSummary, CAMERA_LIMITS, clampOrbit, fitRadius, focusAzimuth, focusView, fullLevels, hexToRgb, homeView, isTap, labelText,
  lerpOrbit, levelColor, levelGlow, levelSwell, MUSCLE_AZIMUTH, normalizeLevel, ONE_SIDED, shortestAngle,
} from '../lib/body3d/logic';
import { buildBase, buildMuscleParts, triangleCount } from '../lib/body3d/mesh';

describe('niveles y color', () => {
  it('normaliza cualquier valor a 0-3 y rellena los músculos que falten', () => {
    expect([undefined, null, 'x', -2, 0.4, 1.6, 3, 9, NaN].map(normalizeLevel)).toEqual([0, 0, 0, 0, 0, 2, 3, 3, 0]);
    const full = fullLevels({ pecho: 3, gemelos: 1 });
    expect(Object.keys(full)).toEqual([...MUSCLES]);
    expect(full.pecho).toBe(3);
    expect(full.dorsales).toBe(0);
    expect(fullLevels(null).pecho).toBe(0);
  });

  it('rampa: neutro frío → ámbar → naranja → rojo, cada nivel distinguible del anterior', () => {
    const [c0, c1, c2, c3] = [0, 1, 2, 3].map((l) => levelColor(l));
    expect(c0![2]).toBeGreaterThan(c0![0]); // el neutro es frío (más azul que rojo)
    for (const c of [c1!, c2!, c3!]) expect(c[0]).toBeGreaterThan(0.9); // los trabajados son cálidos
    expect(c1![1]).toBeGreaterThan(c2![1] + 0.2); // de ámbar a naranja baja el verde…
    expect(c2![1]).toBeGreaterThan(c3![1] + 0.2); // …y de naranja a rojo, más
    const dist = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
    expect(Math.min(dist(c0!, c1!), dist(c1!, c2!), dist(c2!, c3!))).toBeGreaterThan(0.25);
  });

  it('niveles fraccionarios interpolan (transición animada) y los de fuera de rango se acotan', () => {
    const mid = levelColor(1.5);
    const [a, b] = [levelColor(1), levelColor(2)];
    mid.forEach((v, i) => expect(v).toBeCloseTo((a[i]! + b[i]!) / 2, 6));
    expect(levelColor(-1)).toEqual(levelColor(0));
    expect(levelColor(7)).toEqual(levelColor(3));
  });

  it('el rojo del nivel 3 se puede sustituir por el token --move sin tocar los demás', () => {
    const move = hexToRgb('#d43d3d')!;
    expect(levelColor(3, move)).toEqual(move);
    expect(levelColor(2, move)).toEqual(levelColor(2));
    expect(hexToRgb('#fff')).toEqual([1, 1, 1]);
    expect(hexToRgb('rojo')).toBeNull();
    expect(hexToRgb('')).toBeNull();
  });

  it('brillo e hinchazón crecen con el nivel y el 0 no brilla ni se hincha', () => {
    expect(levelGlow(0)).toBe(0);
    expect(levelSwell(0)).toBe(0);
    for (const l of [1, 2, 3]) {
      expect(levelGlow(l)).toBeGreaterThan(levelGlow(l - 1));
      expect(levelSwell(l)).toBeGreaterThan(levelSwell(l - 1));
    }
    expect(levelSwell(3)).toBeLessThanOrEqual(0.008); // unos milímetros: se nota sin deformar
  });
});

describe('cámara', () => {
  it('el encuadre completo se aleja en visores estrechos para que quepa el ancho', () => {
    expect(homeView(0.45).radius).toBeGreaterThan(homeView(1.6).radius);
    expect(fitRadius(1, 0.5, 2)).toBeCloseTo(1 / Math.tan((15 * Math.PI) / 180), 6);
  });

  it('límites de inclinación, zoom y desplazamiento; el giro es libre', () => {
    const c = clampOrbit({ azimuth: 40, polar: 0, radius: 0.01, target: [9, -9, 9] }, 1);
    expect(c.azimuth).toBe(40);
    expect(c.polar).toBe(CAMERA_LIMITS.minPolar);
    expect(c.radius).toBe(CAMERA_LIMITS.minRadius);
    expect(c.target).toEqual([CAMERA_LIMITS.target.x[1], CAMERA_LIMITS.target.y[0], CAMERA_LIMITS.target.z[1]]);
    const far = clampOrbit({ azimuth: 0, polar: 3, radius: 99, target: [0, 0.9, 0] }, 1);
    expect(far.polar).toBe(CAMERA_LIMITS.maxPolar);
    expect(far.radius).toBeCloseTo(homeView(1).radius * CAMERA_LIMITS.maxRadiusFactor, 6);
  });

  it('gira por el camino corto', () => {
    expect(shortestAngle(0.1, 2 * Math.PI - 0.1)).toBeCloseTo(-0.2, 6);
    expect(shortestAngle(0, Math.PI)).toBeCloseTo(Math.PI, 6);
    const a = { azimuth: 0.1, polar: 1.4, radius: 3, target: [0, 0.9, 0] as [number, number, number] };
    const b = { azimuth: 2 * Math.PI - 0.1, polar: 1.4, radius: 1, target: [0, 1.3, 0] as [number, number, number] };
    const mid = lerpOrbit(a, b, 0.5);
    expect(mid.azimuth).toBeCloseTo(0, 6);
    expect(mid.radius).toBeCloseTo(2, 6);
    expect(mid.target[1]).toBeCloseTo(1.1, 6);
  });

  it('cada músculo tiene su lado bueno: los de la espalda se miran por detrás', () => {
    expect(Object.keys(MUSCLE_AZIMUTH).sort()).toEqual([...MUSCLES].sort());
    for (const m of ['dorsales', 'trapecio', 'lumbares', 'gluteos', 'isquios', 'gemelos'] as const) expect(Math.cos(MUSCLE_AZIMUTH[m])).toBeLessThan(0);
    for (const m of ['pecho', 'abdominales', 'cuadriceps', 'biceps'] as const) expect(Math.cos(MUSCLE_AZIMUTH[m])).toBeGreaterThan(0);
  });

  it('al tocar conserva el giro si ya se ve el músculo; desde fuera va a su vista canónica', () => {
    expect(focusAzimuth(0.6, 'pecho', false)).toBe(0.6);
    expect(focusAzimuth(0.6, 'pecho', true)).toBeCloseTo(0, 6);
    expect(Math.cos(focusAzimuth(0.2, 'dorsales', false))).toBeCloseTo(-1, 6); // de frente no se ve: gira
    expect(focusAzimuth(0, 'triceps', true, true)).toBeCloseTo(-MUSCLE_AZIMUTH.triceps, 6); // lado espejado
    expect([...ONE_SIDED].sort()).toEqual(['antebrazos', 'biceps', 'hombros', 'triceps']);
  });

  it('enfocar un músculo acerca la cámara, apunta a su altura y respeta los límites', () => {
    const home = homeView(0.5);
    const v = focusView('gemelos', { center: [0, 0.36, -0.05], size: [0.3, 0.2, 0.06] }, home, 0.5, true);
    expect(v.radius).toBeLessThan(home.radius * 0.7);
    expect(v.radius).toBeGreaterThanOrEqual(CAMERA_LIMITS.minRadius);
    expect(v.target[1]).toBeCloseTo(0.36, 6);
    expect(v).toEqual(clampOrbit(v, 0.5));
  });
});

describe('gestos y textos', () => {
  it('un toque es corto y quieto; lo demás es arrastre', () => {
    expect(isTap(2, 3, 120)).toBe(true);
    expect(isTap(12, 0, 120)).toBe(false);
    expect(isTap(0, 0, 900)).toBe(false);
  });

  it('etiqueta: nombre en español y nivel en palabras', () => {
    expect(labelText('gluteos', 3)).toEqual({ name: 'Glúteos', level: 'Intenso' });
    expect(labelText('biceps', 0)).toEqual({ name: MUSCLE_LABEL.biceps, level: 'Sin trabajar' });
  });

  it('aria-label resume lo trabajado, de más a menos intenso', () => {
    expect(ariaSummary({ pecho: 3, hombros: 2, triceps: 2, abdominales: 1 })).toBe(
      'Cuerpo en 3D con los músculos trabajados. Intenso: pecho. Medio: hombros y tríceps. Ligero: abdominales.',
    );
    expect(ariaSummary({})).toBe('Cuerpo en 3D. Ningún músculo trabajado.');
    expect(ariaSummary(undefined)).toBe('Cuerpo en 3D. Ningún músculo trabajado.');
  });
});

describe('anatomía generada', () => {
  const parts = buildMuscleParts();
  const base = buildBase();

  it('los parches cubren los 13 músculos y se apoyan en lofts que existen, dentro de su recorrido', () => {
    const covered = new Set(PATCHES.map((p) => p.muscle).filter(Boolean));
    expect([...covered].sort()).toEqual([...MUSCLES].sort());
    for (const p of PATCHES) {
      const loft = LOFTS.find((l) => l.id === p.loft);
      expect(loft, `${p.id} → ${p.loft}`).toBeDefined();
      const s = loft!.keys.map((k) => k[0]);
      for (const row of p.rows) {
        expect(row[0], p.id).toBeGreaterThanOrEqual(Math.min(...s));
        expect(row[0], p.id).toBeLessThanOrEqual(Math.max(...s));
        expect(row[2], p.id).toBeGreaterThan(row[1]);
      }
    }
  });

  it('cada músculo tiene mallas a los dos lados, espejadas en X', () => {
    for (const m of MUSCLES) {
      const own = parts.filter((p) => p.muscle === m);
      const left = own.filter((p) => p.side === 'izq');
      const right = own.filter((p) => p.side === 'der');
      expect(left.length, m).toBeGreaterThan(0);
      expect(right.length, m).toBe(left.length);
      for (let i = 0; i < left.length; i++) {
        const [l, r] = [left[i]!, right[i]!];
        expect(r.positions[0]).toBeCloseTo(-l.positions[0]!, 6);
        expect(r.positions[1]).toBeCloseTo(l.positions[1]!, 6);
      }
    }
    // Los músculos de recto abdominal y deltoides tienen las piezas que se prometen.
    expect(parts.filter((p) => p.muscle === 'abdominales' && p.side === 'izq' && p.id.startsWith('recto')).length).toBe(4);
    expect(parts.filter((p) => p.muscle === 'hombros' && p.side === 'izq').length).toBe(3);
    expect(parts.filter((p) => p.muscle === 'cuadriceps' && p.side === 'izq').length).toBe(3);
  });

  it('geometría sana: sin NaN, índices válidos, peso de borde 0-1 y dentro de la talla del cuerpo', () => {
    for (const mesh of [base, ...parts]) {
      const n = mesh.positions.length / 3;
      expect(mesh.positions.every((v) => Number.isFinite(v))).toBe(true);
      expect(mesh.indices.length % 3).toBe(0);
      expect(Math.max(...mesh.indices)).toBeLessThan(n);
    }
    for (const p of parts) {
      expect(p.bulge.length).toBe(p.positions.length / 3);
      expect(p.uvs.length).toBe((p.positions.length / 3) * 2);
      expect(Math.min(...p.bulge)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...p.bulge)).toBeLessThanOrEqual(1.0001);
      expect(Math.max(...p.bulge)).toBeGreaterThan(0.8); // hay vientre
    }
    let minY = Infinity;
    let maxY = -Infinity;
    let maxX = 0;
    for (let i = 0; i < base.positions.length; i += 3) {
      maxX = Math.max(maxX, Math.abs(base.positions[i]!));
      minY = Math.min(minY, base.positions[i + 1]!);
      maxY = Math.max(maxY, base.positions[i + 1]!);
    }
    expect(maxY).toBeCloseTo(1.8, 1); // 1,80 m ≈ 7,5 cabezas
    expect(minY).toBeGreaterThan(-0.02);
    expect(minY).toBeLessThan(0.02);
    expect(maxX).toBeLessThan(0.45);
  });

  it('cabe en el presupuesto de un móvil medio (≤ 60 000 triángulos)', () => {
    expect(triangleCount([base, ...parts])).toBeLessThanOrEqual(60000);
    expect(parts.length).toBeGreaterThanOrEqual(50);
  });
});
