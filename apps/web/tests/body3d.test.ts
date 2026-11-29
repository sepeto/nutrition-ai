// Cuerpo 3D: lo que se puede comprobar sin WebGL — rampa de un solo tono por nivel, límites y encuadres de cámara, toque
// frente a arrastre, textos accesibles, y que la anatomía generada cubre los 13 músculos sin pasarse de triángulos.
import { describe, expect, it } from 'vitest';
import { MUSCLES, MUSCLE_LABEL } from '@nutrition/shared';
import { LOFTS, PATCHES } from '../lib/body3d/anatomy';
import {
  ariaSummary, bodyHeightInFrame, CAMERA_LIMITS, clampOrbit, frameHeightForBody, VIEWER_INSETS, fitRadius, focusAzimuth, focusView, FOV_DEG, fullLevels, hexToRgb, homeView, isTap,
  labelText, lerpOrbit, LEVEL_RAMP, LEVEL_WORD, levelColor, levelContour, levelGlow, levelSwell, MUSCLE_AZIMUTH, normalizeLevel,
  ONE_SIDED, parseCssColor, rampFromTokens, shortestAngle, SKIN_RGB, START_AZIMUTH,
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

  const dist = (x: number[], y: number[]) => Math.hypot(x[0]! - y[0]!, x[1]! - y[1]!, x[2]! - y[2]!);
  const saturation = (c: number[]) => (Math.max(...c) - Math.min(...c)) / Math.max(...c);

  it('rampa de un solo tono: el nivel 0 es casi la piel y los trabajados son rojos, cada vez más saturados', () => {
    const [c0, c1, c2, c3] = [0, 1, 2, 3].map((l) => levelColor(l));
    expect(dist(c0!, SKIN_RGB)).toBeLessThan(0.08); // solo se intuye
    for (const c of [c1!, c2!, c3!]) {
      expect(c[0]).toBeGreaterThan(c[1]); // rojo: ni ámbar ni naranja
      expect(c[0]).toBeGreaterThan(c[2]);
      expect(Math.abs(c[1] - c[2])).toBeLessThan(0.06); // mismo tono en los tres
    }
    expect(saturation(c2!)).toBeGreaterThan(saturation(c1!) + 0.15);
    expect(saturation(c3!)).toBeGreaterThan(saturation(c2!) + 0.15);
    expect(Math.min(dist(c0!, c1!), dist(c1!, c2!), dist(c2!, c3!))).toBeGreaterThan(0.25);
    expect([LEVEL_WORD[1], LEVEL_WORD[2], LEVEL_WORD[3]]).toEqual(['Ligero', 'Medio', 'Intenso']);
  });

  it('niveles fraccionarios interpolan (transición animada) y los de fuera de rango se acotan', () => {
    const mid = levelColor(1.5);
    const [a, b] = [levelColor(1), levelColor(2)];
    mid.forEach((v, i) => expect(v).toBeCloseTo((a[i]! + b[i]!) / 2, 6));
    expect(levelColor(-1)).toEqual(levelColor(0));
    expect(levelColor(7)).toEqual(levelColor(3));
  });

  it('los niveles 1-3 salen de los tokens --m1…--m3; el 0 es siempre la piel del visor', () => {
    const tokens = { m1: hexToRgb('#7a3834'), m2: hexToRgb('#c04f49'), m3: hexToRgb('#ff7a70') }; // tema oscuro de la app
    const ramp = rampFromTokens(tokens);
    expect(ramp[0]).toEqual(LEVEL_RAMP[0]);
    expect(ramp[3]).toEqual(tokens.m3); // el intenso va pleno
    // Ligero y medio se funden algo con la piel: quedan entre la piel y el token, más cerca del token.
    for (const [i, t] of [[1, tokens.m1!], [2, tokens.m2!]] as const) {
      expect(dist(ramp[i], t)).toBeLessThan(dist(ramp[i], SKIN_RGB));
      expect(dist(ramp[i], t)).toBeGreaterThan(0);
    }
    expect(dist(ramp[2], tokens.m2!)).toBeLessThan(dist(ramp[1], tokens.m1!) + 0.2);
    // Sin tokens (o con alguno que falte), los de reserva.
    expect(rampFromTokens(null)).toEqual(rampFromTokens({}));
    expect(rampFromTokens({ m3: tokens.m3 })[1]).toEqual(rampFromTokens(null)[1]);
    expect(levelColor(3, ramp)).toEqual(tokens.m3);
  });

  it('entiende los colores que devuelve el navegador', () => {
    expect(hexToRgb('#fff')).toEqual([1, 1, 1]);
    expect(hexToRgb('rojo')).toBeNull();
    expect(hexToRgb('')).toBeNull();
    expect(parseCssColor(' #d43d3d ')).toEqual(hexToRgb('#d43d3d'));
    expect(parseCssColor('rgb(255, 0, 51)')).toEqual([1, 0, 0.2]);
    expect(parseCssColor('rgba(255 0 51 / 0.5)')).toEqual([1, 0, 0.2]);
    expect(parseCssColor('color(srgb 1 0.5 0.25)')).toEqual([1, 0.5, 0.25]);
    expect(parseCssColor('var(--m1)')).toBeNull();
    expect(parseCssColor('')).toBeNull();
  });

  it('brillo e hinchazón crecen con el nivel, el 0 no brilla ni se hincha y solo el intenso lleva contorno', () => {
    expect(levelGlow(0)).toBe(0);
    expect(levelSwell(0)).toBe(0);
    for (const l of [1, 2, 3]) {
      expect(levelGlow(l)).toBeGreaterThan(levelGlow(l - 1));
      expect(levelSwell(l)).toBeGreaterThan(levelSwell(l - 1));
    }
    expect(levelSwell(3)).toBeLessThanOrEqual(0.008); // unos milímetros: se nota sin deformar
    expect(levelGlow(3)).toBeLessThanOrEqual(0.25); // poco emisivo: el rojo intenso no se lava
    expect([0, 1, 2, 3].map(levelContour)).toEqual([0, 0, 0, 1]);
    expect(levelContour(2.5)).toBeCloseTo(0.5, 6);
  });
});

describe('cámara', () => {
  it('el encuadre completo se aleja en visores estrechos para que quepa el ancho', () => {
    expect(homeView(0.45).radius).toBeGreaterThan(homeView(1.6).radius);
    expect(fitRadius(1, 0.5, 2)).toBeCloseTo(1 / Math.tan((15 * Math.PI) / 180), 6);
  });

  it('el cuerpo 3D y la figura plana miden lo mismo: el alto del visor sale del alto de cuerpo que se quiere', () => {
    const t = Math.tan((FOV_DEG * Math.PI) / 360);
    const frame = frameHeightForBody(300);
    expect(bodyHeightInFrame(frame)).toBeCloseTo(300, 6);
    // Lo mismo, medido con la cámara de verdad: 1,8 m de cuerpo en un visor de móvil (330 px de ancho) con su cromo.
    const view = homeView(330 / frame, 0, { top: VIEWER_INSETS.full.top / frame, bottom: VIEWER_INSETS.full.bottom / frame });
    expect((1.8 / (2 * view.radius * t)) * frame).toBeCloseTo(300, 4);
    // El visor compacto casi no tiene cromo: el cuerpo ocupa casi todo su alto.
    expect(bodyHeightInFrame(240, VIEWER_INSETS.compact)).toBeGreaterThan(210);
  });

  it('el encuadre deja libres las franjas del cromo: los pies quedan por encima de la barra de botones', () => {
    const t = Math.tan((FOV_DEG * Math.PI) / 360);
    // Posición vertical en pantalla (0 arriba, 1 abajo) de una altura del cuerpo, con la cámara a la altura del objetivo.
    const screenY = (v: { radius: number; target: number[] }, y: number) => 0.5 - (y - v.target[1]!) / (2 * v.radius * t);
    for (const aspect of [0.45, 0.8, 1.6]) {
      const plain = homeView(aspect);
      const framed = homeView(aspect, 0, { top: 0.08, bottom: 0.15 });
      expect(framed.radius).toBeGreaterThanOrEqual(plain.radius);
      expect(screenY(framed, 0)).toBeLessThanOrEqual(1 - 0.15 + 1e-9); // suelo, sobre la barra
      expect(screenY(framed, 1.78)).toBeGreaterThanOrEqual(0.08 - 1e-9); // coronilla, bajo la leyenda
      expect(screenY(plain, 0)).toBeGreaterThan(screenY(framed, 0));
    }
    // En un visor alto el cuerpo llena casi todo el alto libre.
    const tall = homeView(1.6);
    expect(screenY(tall, 0) - screenY(tall, 1.78)).toBeGreaterThan(0.9);
    expect(START_AZIMUTH).toBeGreaterThan(0.3); // arranca de frente a tres cuartos…
    expect(START_AZIMUTH).toBeLessThan(0.9); // …no de perfil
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

  it('los parches cubren todos los músculos y se apoyan en lofts que existen, dentro de su recorrido', () => {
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
      // Contorno: el músculo asoma de la piel (rise pasa de negativo a 1) y cada vértice trae la dirección de su fibra.
      expect(p.rise.length).toBe(p.bulge.length);
      expect(Math.min(...p.rise)).toBeLessThan(0);
      expect(Math.max(...p.rise)).toBeGreaterThan(0.8);
      expect(p.tangents.length).toBe(p.positions.length);
      for (let i = 0; i < p.tangents.length; i += 3 * 7) expect(Math.hypot(p.tangents[i]!, p.tangents[i + 1]!, p.tangents[i + 2]!)).toBeCloseTo(1, 4);
    }
    let minY = Infinity;
    let maxY = -Infinity;
    let maxX = 0;
    for (let i = 0; i < base.positions.length; i += 3) {
      maxX = Math.max(maxX, Math.abs(base.positions[i]!));
      minY = Math.min(minY, base.positions[i + 1]!);
      maxY = Math.max(maxY, base.positions[i + 1]!);
    }
    expect(maxY).toBeCloseTo(1.78, 2); // 1,78 m, con la cabeza pequeña (≈ 8 cabezas: figura atlética)
    expect(minY).toBeGreaterThan(-0.02);
    expect(minY).toBeLessThan(0.02);
    expect(maxX).toBeLessThan(0.45);
  });

  it('proporciones atléticas: hombros anchos, cintura estrecha, muslo y gemelo llenos', () => {
    const torso = LOFTS.find((l) => l.id === 'torso')!;
    const rx = (y: number) => torso.keys.reduce((best, k) => (Math.abs(k[0] - y) < Math.abs(best[0] - y) ? k : best))[4];
    expect(rx(1.36)).toBeGreaterThanOrEqual(0.185);
    expect(rx(1.12)).toBeLessThan(rx(1.36) * 0.8); // talle en V
    const shoulder = LOFTS.find((l) => l.id === 'brazo')!.keys.find((k) => k[0] === 0.125)!;
    expect(shoulder[1]).toBeGreaterThanOrEqual(0.205);
    const leg = LOFTS.find((l) => l.id === 'pierna')!;
    expect(Math.max(...leg.keys.map((k) => k[4]))).toBeGreaterThan(0.095); // muslo
    expect(LOFTS.find((l) => l.id === 'cuello')!.keys[0]![4]).toBeGreaterThanOrEqual(0.066);
  });

  it('musculatura continua: láminas finas (no almohadillas) y cabezas vecinas que se solapan en el surco', () => {
    for (const p of PATCHES) expect(p.thick, p.id).toBeLessThanOrEqual(0.02);
    const mid = (id: string) => {
      const rows = PATCHES.find((p) => p.id === id)!.rows;
      return rows[Math.floor(rows.length / 2)]!;
    };
    // Cuádriceps: externo → recto → interno sin franja de piel entre ellos.
    expect(mid('vasto externo')[2]).toBeGreaterThan(mid('recto femoral')[1]);
    expect(mid('recto femoral')[2]).toBeGreaterThan(mid('vasto interno')[1]);
    // Gemelos e isquios: las dos cabezas se tocan por detrás (-90°).
    expect(mid('gemelo interno')[2]).toBeGreaterThan(mid('gemelo externo')[1]);
    expect(mid('semitendinoso')[2]).toBeGreaterThan(mid('biceps femoral')[1]);
    // El glúteo medio no asoma de frente, y los lumbares acaban sobre el glúteo.
    for (const row of PATCHES.find((p) => p.id === 'gluteo medio')!.rows) expect(row[2]).toBeLessThan(0);
    expect(Math.min(...PATCHES.find((p) => p.id === 'erector espinal')!.rows.map((r) => r[0]))).toBeGreaterThanOrEqual(0.98);
    // La nuca está cubierta (es «cuello» desde que el cuello es un músculo propio) y la escápula también.
    expect(PATCHES.filter((p) => p.muscle === 'cuello').map((p) => p.loft)).toEqual(['cuello', 'cuello']);
    expect(PATCHES.filter((p) => p.muscle === 'dorsales').length).toBe(2);
  });

  it('cabe en el presupuesto de un móvil medio (≤ 60 000 triángulos)', () => {
    expect(triangleCount([base, ...parts])).toBeLessThanOrEqual(60000);
    expect(parts.length).toBeGreaterThanOrEqual(50);
  });
});

describe('partes de un músculo sobre el modelo', () => {
  it('cada músculo con partes las reparte todas, y el punto de enganche de cada una cae en su parte', async () => {
    const { PART_BANDS, DEEP_PARTS, bandOf, bandParts, partT, partIndex } = await import('../lib/body3d/logic');
    const { partsOf } = await import('@nutrition/shared');
    for (const [muscle, bands] of Object.entries(PART_BANDS)) {
      expect([...bands!.parts].sort(), muscle).toEqual(partsOf(muscle as never).filter((p) => !DEEP_PARTS.has(p)).sort());
      expect(bands!.cuts.length, muscle).toBe(bands!.parts.length - 1 - (bands!.outer ? 1 : 0));
      expect(bands!.anchors.map((a) => partIndex(bands!, a)), muscle).toEqual(bands!.parts.map((_, i) => i));
    }
    expect(PART_BANDS.pecho!.parts.at(-1)).toBe('pecho.superior'); // arriba del todo
    expect(PART_BANDS.hombros!.parts.at(-1)).toBe('hombros.anterior'); // delante del todo
    // Abanicos: junto al esternón el pecho se reparte de abajo arriba; hacia la axila, las tres partes se juntan.
    const chest = (m: number, y: number) => PART_BANDS.pecho!.parts[bandOf(partT(PART_BANDS.pecho!, [m, y, 0.5]), PART_BANDS.pecho!.cuts)];
    expect([chest(0, 0.1), chest(0, 0.55), chest(0, 0.95)]).toEqual(['pecho.inferior', 'pecho.medio', 'pecho.superior']);
    expect([chest(0.9, 0.4), chest(0.9, 0.7)]).toEqual(['pecho.inferior', 'pecho.superior']);
    // Glúteo: la nalga es el mayor; por encima, el medio; y pegado al borde de arriba, el menor.
    const glute = (m: number, y: number) => PART_BANDS.gluteos!.parts[bandOf(partT(PART_BANDS.gluteos!, [m, y, 0.5]), PART_BANDS.gluteos!.cuts)];
    expect([glute(0.3, 0.3), glute(0.9, 0.2), glute(0.3, 0.9), glute(0.6, 0.95)]).toEqual(['gluteos.mayor', 'gluteos.mayor', 'gluteos.medio', 'gluteos.menor']);
    // Abdominales: el recto se parte por el ombligo y, a los lados, los oblicuos a cualquier altura.
    const abs = (m: number, y: number) => PART_BANDS.abdominales!.parts[partIndex(PART_BANDS.abdominales!, [m, y, 0.5])];
    expect([abs(0.1, 0.1), abs(0.1, 0.9), abs(0.8, 0.1), abs(0.8, 0.9)]).toEqual(['abdominales.inferior', 'abdominales.superior', 'abdominales.oblicuos', 'abdominales.oblicuos']);
    // Trapecio: junto a la columna va de abajo arriba; lo de abajo sube hacia el hombro.
    const trap = (m: number, y: number) => PART_BANDS.trapecio!.parts[partIndex(PART_BANDS.trapecio!, [m, y, 0.5])];
    expect([trap(0, 0.1), trap(0, 0.65), trap(0, 0.95), trap(0.8, 0.6)]).toEqual(['trapecio.inferior', 'trapecio.medio', 'trapecio.superior', 'trapecio.inferior']);
    // Cuádriceps: de dentro afuera, la lágrima, el centro y la cara de fuera.
    const quad = (m: number) => PART_BANDS.cuadriceps!.parts[partIndex(PART_BANDS.cuadriceps!, [m, 0.5, 0.5])];
    expect([quad(0.2), quad(0.55), quad(0.9)]).toEqual(['cuadriceps.interno', 'cuadriceps.recto', 'cuadriceps.lateral']);
    // El core no tiene franja: es una faja a la altura de la cintura, con su etiqueta la última, y toda parte profunda la tiene.
    const deep = PART_BANDS.abdominales!.deep!;
    expect(deep.part).toBe('abdominales.profundo');
    expect(deep.y[0]).toBeGreaterThan(0);
    expect(deep.y[1]).toBeLessThan(0.7);
    expect(deep.y[0]).toBeLessThan(deep.anchor[1]);
    expect(deep.anchor[1]).toBeLessThan(deep.y[1]);
    expect(bandParts(PART_BANDS.abdominales!)).toEqual([...PART_BANDS.abdominales!.parts, 'abdominales.profundo']);
    expect(bandParts(PART_BANDS.pecho!)).toEqual(PART_BANDS.pecho!.parts);
    for (const p of DEEP_PARTS) expect(Object.values(PART_BANDS).some((b) => b!.deep?.part === p), p).toBe(true);
    expect(bandOf(-0.2, [0.3, 0.6])).toBe(0);
    expect(bandOf(1.4, [0.3, 0.6])).toBe(2);
  });

  it('las etiquetas se apilan sin pisarse, conservan el orden y no se salen del visor', async () => {
    const { stackLabels } = await import('../lib/body3d/logic');
    expect(stackLabels([100, 200, 300], 46, 0, 500)).toEqual([100, 200, 300]); // ya caben: no se mueven
    const same = stackLabels([200, 200, 200], 46, 0, 500); // tres puntos a la misma altura (hombro de lado)
    expect(same).toEqual([154, 200, 246]);
    const low = stackLabels([480, 490, 495], 46, 30, 500);
    expect(low[2]).toBe(500);
    expect(low[1]! - low[0]!).toBeGreaterThanOrEqual(46);
    expect(stackLabels([300, 100], 46, 0, 500)).toEqual([300, 100]); // el orden de entrada se respeta
    expect(stackLabels([], 46, 0, 500)).toEqual([]);
  });
});
