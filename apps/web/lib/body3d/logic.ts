// Lógica pura del cuerpo 3D (sin three ni DOM): niveles, rampa de color, límites y encuadres de cámara, distinción
// toque/arrastre y textos accesibles. La usan la escena (`scene.ts`), el envoltorio React (`Body3D.tsx`) y los tests.
import { MUSCLES, MUSCLE_LABEL, type MuscleId, type MusclePartId } from '@nutrition/shared';

export type MuscleLevel = 0 | 1 | 2 | 3;
export type MuscleLevels = Partial<Record<MuscleId, MuscleLevel>>;
export type RGB = [number, number, number];

/** Nivel en palabras, para la etiqueta flotante y el texto accesible. */
export const LEVEL_WORD: Record<MuscleLevel, string> = { 0: 'Sin trabajar', 1: 'Ligero', 2: 'Medio', 3: 'Intenso' };

/** Cualquier valor → nivel válido (0-3 entero). Lo que no sea un número cuenta como 0. */
export function normalizeLevel(value: unknown): MuscleLevel {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0;
  return Math.min(3, Math.max(0, n)) as MuscleLevel;
}

/** Todos los músculos con su nivel, rellenando con 0 los que no vengan. */
export function fullLevels(levels: MuscleLevels | null | undefined): Record<MuscleId, MuscleLevel> {
  const out = {} as Record<MuscleId, MuscleLevel>;
  for (const m of MUSCLES) out[m] = normalizeLevel(levels?.[m]);
  return out;
}

// ---------- Color ----------

/** `#rrggbb` o `#rgb` → componentes sRGB 0-1. Devuelve null si no es un hex válido. */
export function hexToRgb(hex: string): RGB | null {
  const h = hex.trim().replace(/^#/, '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as RGB;
}

/** `#hex`, `rgb(r g b)`, `rgba(r, g, b, a)` o `color(srgb r g b)` → componentes sRGB 0-1. Null si no se entiende. */
export function parseCssColor(value: string): RGB | null {
  const v = value.trim();
  if (v.startsWith('#')) return hexToRgb(v);
  const rgb = /^rgba?\(([^)]+)\)$/i.exec(v);
  const srgb = /^color\(\s*srgb\s+([^)]+)\)$/i.exec(v);
  const body = rgb?.[1] ?? srgb?.[1];
  if (!body) return null;
  const parts = body.split('/')[0]!.split(/[\s,]+/).filter(Boolean).slice(0, 3);
  if (parts.length < 3) return null;
  const out = parts.map((part) => {
    const n = parseFloat(part);
    return part.endsWith('%') ? n / 100 : rgb ? n / 255 : n;
  });
  if (out.some((n) => !Number.isFinite(n))) return null;
  return out.map((n) => Math.min(1, Math.max(0, n))) as RGB;
}

/** Color de la piel holograma del visor (sRGB). */
export const SKIN_RGB: RGB = [0.086, 0.188, 0.29];

/**
 * Rampa por nivel en sRGB, de UN solo tono: el nivel 0 es casi la piel (solo se intuye el surco) y los trabajados van de
 * rosa claro a rojo intenso. Los niveles 1-3 son valores de reserva: en la app se sustituyen por los tokens `--m1`…`--m3`.
 */
export const LEVEL_RAMP: [RGB, RGB, RGB, RGB] = [
  [0.105, 0.222, 0.335], // 0 · casi piel
  [0.953, 0.714, 0.682], // 1 · rosa claro (#f3b6ae)
  [0.894, 0.408, 0.373], // 2 · rojo medio (#e4685f)
  [0.769, 0.165, 0.165], // 3 · rojo intenso (#c42a2a)
];

/** Cuánto del color del token se ve sobre la piel en cada nivel: lo ligero es un tinte, lo intenso va pleno. */
export const LEVEL_COVER = [0, 0.66, 0.88, 1] as const;

/**
 * Rampa del visor a partir de los tokens `--m1`…`--m3` (los que falten, de reserva). El nivel 0 es siempre la piel del
 * visor, y los niveles 1 y 2 se funden un poco con ella (`LEVEL_COVER`): sobre fondo oscuro un rosa claro sin fundir
 * llamaría más la atención que el rojo intenso, justo al revés de lo que se quiere contar.
 */
export function rampFromTokens(tokens: { m1?: RGB | null; m2?: RGB | null; m3?: RGB | null } | null | undefined): [RGB, RGB, RGB, RGB] {
  const src = [LEVEL_RAMP[0], tokens?.m1 ?? LEVEL_RAMP[1], tokens?.m2 ?? LEVEL_RAMP[2], tokens?.m3 ?? LEVEL_RAMP[3]];
  return src.map((c, i) => {
    const k = LEVEL_COVER[i]!;
    return i === 0 ? c : (c.map((x, j) => SKIN_RGB[j]! + (x - SKIN_RGB[j]!) * k) as RGB);
  }) as [RGB, RGB, RGB, RGB];
}

export const rgbCss = (c: RGB): string => `rgb(${c.map((x) => Math.round(x * 255)).join(' ')})`;

/** Color (sRGB 0-1) de un nivel, admitiendo niveles fraccionarios para la transición animada. */
export function levelColor(level: number, ramp: readonly RGB[] = LEVEL_RAMP): RGB {
  const l = Math.min(3, Math.max(0, level));
  const i = Math.min(2, Math.floor(l));
  const f = l - i;
  const a = ramp[i]!;
  const b = ramp[i + 1]!;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

/** Emisivo por nivel (0-1): poco, para que el rojo no se lave; crece con el nivel. */
export function levelGlow(level: number): number {
  const l = Math.min(3, Math.max(0, level));
  const stops = [0, 0.06, 0.12, 0.2];
  const i = Math.min(2, Math.floor(l));
  return stops[i]! + (stops[i + 1]! - stops[i]!) * (l - i);
}

/** Contorno luminoso (0-1): solo el nivel intenso; entra progresivamente entre 2 y 3. */
export function levelContour(level: number): number {
  return Math.min(1, Math.max(0, level - 2));
}

/** Hinchazón por nivel, en metros sobre la normal en el vientre del músculo (≈ +2-5 % de grosor aparente). */
export function levelSwell(level: number): number {
  return (Math.min(3, Math.max(0, level)) / 3) * 0.004;
}

// ---------- Cámara ----------

export interface OrbitState {
  /** Giro horizontal en radianes: 0 = de frente, π = de espaldas. */
  azimuth: number;
  /** Ángulo desde la vertical: π/2 = a la altura del objetivo. */
  polar: number;
  /** Distancia de la cámara al objetivo, en metros. */
  radius: number;
  target: [number, number, number];
}

export const BODY_HEIGHT = 1.8;
export const FOV_DEG = 30;

export const CAMERA_LIMITS = {
  minPolar: (40 * Math.PI) / 180,
  maxPolar: (115 * Math.PI) / 180,
  minRadius: 0.55,
  /** El máximo real es el encuadre completo × este margen (depende del aspecto del visor). */
  maxRadiusFactor: 1.3,
  target: { x: [-0.42, 0.42], y: [0.02, 1.82], z: [-0.2, 0.2] },
} as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Distancia a la que cabe una caja de media altura `halfH` y media anchura `halfW` con ese campo de visión y aspecto. */
export function fitRadius(halfH: number, halfW: number, aspect: number, fovDeg = FOV_DEG): number {
  const t = Math.tan((fovDeg * Math.PI) / 360);
  return Math.max(halfH / t, halfW / (t * Math.max(0.1, aspect)));
}

/** Giro con el que arranca el visor: de frente a tres cuartos. */
export const START_AZIMUTH = 0.5;

/** Franjas del visor ocupadas por el cromo (leyenda arriba, botones abajo), como fracción de su alto. */
export interface ViewInsets {
  top?: number;
  bottom?: number;
}

/** Media altura (m) que encuadra la vista completa: el cuerpo (1,8 m) y un pelo de aire por arriba y por abajo. */
const HOME_HALF = 0.95;

/** Franjas del visor que ocupa el cromo, en px: el encuadre del cuerpo las deja libres. */
export const VIEWER_INSETS = { full: { top: 34, bottom: 66 }, compact: { top: 4, bottom: 6 } } as const;

/**
 * Alto en px con el que se dibuja el cuerpo en un visor de ese alto (vista completa, visor no más estrecho que el
 * cuerpo). Sirve para que la figura plana y el 3D se vean igual de grandes.
 */
export function bodyHeightInFrame(frame: number, insets: { top: number; bottom: number } = VIEWER_INSETS.full): number {
  return Math.max(0, frame - insets.top - insets.bottom) * (BODY_HEIGHT / (2 * HOME_HALF));
}

/** Lo contrario: el alto de visor que hace falta para que el cuerpo se dibuje con `body` px de alto. */
export function frameHeightForBody(body: number, insets: { top: number; bottom: number } = VIEWER_INSETS.full): number {
  return body * ((2 * HOME_HALF) / BODY_HEIGHT) + insets.top + insets.bottom;
}

/**
 * Vista completa del cuerpo para un aspecto dado. Con `insets`, el cuerpo se encaja en la franja libre: la barra de
 * botones no tapa los pies ni la plataforma, y la leyenda no pisa la cabeza.
 */
export function homeView(aspect: number, azimuth = 0, insets: ViewInsets = {}): OrbitState {
  const top = clamp(insets.top ?? 0, 0, 0.3);
  const bottom = clamp(insets.bottom ?? 0, 0, 0.3);
  const free = 1 - top - bottom;
  const t = Math.tan((FOV_DEG * Math.PI) / 360);
  const radius = Math.max(HOME_HALF / (t * free), 0.44 / (t * Math.max(0.1, aspect)));
  // Alto visible a la distancia del objetivo: el centro del cuerpo se sube lo que haga falta para centrarlo en lo libre.
  const visible = 2 * radius * t;
  return { azimuth, polar: (84 * Math.PI) / 180, radius, target: [0, 0.885 - ((bottom - top) / 2) * visible, 0] };
}

/** Aplica los límites de inclinación, zoom y desplazamiento. El giro horizontal es libre. */
export function clampOrbit(s: OrbitState, aspect: number, insets: ViewInsets = {}): OrbitState {
  const maxRadius = homeView(aspect, 0, insets).radius * CAMERA_LIMITS.maxRadiusFactor;
  const t = CAMERA_LIMITS.target;
  return {
    azimuth: s.azimuth,
    polar: clamp(s.polar, CAMERA_LIMITS.minPolar, CAMERA_LIMITS.maxPolar),
    radius: clamp(s.radius, CAMERA_LIMITS.minRadius, maxRadius),
    target: [clamp(s.target[0], t.x[0], t.x[1]), clamp(s.target[1], t.y[0], t.y[1]), clamp(s.target[2], t.z[0], t.z[1])],
  };
}

/** Diferencia angular más corta de `from` a `to`, en (-π, π]. */
export function shortestAngle(from: number, to: number): number {
  let d = (to - from) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

export function easeInOut(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Mezcla dos estados de cámara (el giro por el camino corto). */
export function lerpOrbit(a: OrbitState, b: OrbitState, t: number): OrbitState {
  const m = (x: number, y: number) => x + (y - x) * t;
  return {
    azimuth: a.azimuth + shortestAngle(a.azimuth, b.azimuth) * t,
    polar: m(a.polar, b.polar),
    radius: m(a.radius, b.radius),
    target: [m(a.target[0], b.target[0]), m(a.target[1], b.target[1]), m(a.target[2], b.target[2])],
  };
}

/** Desde dónde se ve mejor cada músculo: giro canónico en radianes (0 frente, π espalda, intermedios de tres cuartos). */
export const MUSCLE_AZIMUTH: Record<MuscleId, number> = {
  pecho: 0,
  hombros: 0.5,
  biceps: 0.35,
  triceps: Math.PI - 0.5,
  antebrazos: 0.9,
  abdominales: 0,
  dorsales: Math.PI,
  trapecio: Math.PI,
  lumbares: Math.PI,
  gluteos: Math.PI,
  cuadriceps: 0,
  isquios: Math.PI,
  aductores: 0,
  gemelos: Math.PI,
  tibial: 0.35,
  cuello: 0.45,
};

/**
 * Giro al enfocar un músculo. Si se pide desde fuera (`force`) va al canónico; si el usuario lo ha tocado es que ya lo
 * está viendo, así que se conserva su giro (solo se acerca), salvo que esté viéndolo casi de canto.
 */
export function focusAzimuth(current: number, muscle: MuscleId, force: boolean, mirror = false): number {
  const canonical = mirror ? -MUSCLE_AZIMUTH[muscle] : MUSCLE_AZIMUTH[muscle];
  if (force) return current + shortestAngle(current, canonical);
  return Math.abs(shortestAngle(current, canonical)) <= 1.25 ? current : current + shortestAngle(current, canonical);
}

/** Músculos del brazo: están tan separados a un lado y a otro que se encuadra un solo brazo, no los dos. */
export const ONE_SIDED: ReadonlySet<MuscleId> = new Set<MuscleId>(['hombros', 'biceps', 'triceps', 'antebrazos']);

/**
 * Encuadre de un músculo a partir de su caja (centro y tamaño en metros). `mirror` = la caja es la del lado -X
 * (el giro canónico se espeja).
 */
export function focusView(
  muscle: MuscleId,
  box: { center: [number, number, number]; size: [number, number, number] },
  current: OrbitState,
  aspect: number,
  force: boolean,
  mirror = false,
): OrbitState {
  const halfH = box.size[1] / 2 + 0.07;
  const halfW = Math.max(box.size[0], box.size[2]) / 2 + 0.07;
  // Margen generoso: se ve el músculo con sus vecinos, no un primer plano sin contexto.
  const radius = fitRadius(halfH, halfW, aspect) * 1.25 + 0.4;
  return clampOrbit(
    {
      azimuth: focusAzimuth(current.azimuth, muscle, force, mirror),
      polar: (82 * Math.PI) / 180,
      radius,
      target: [box.center[0], box.center[1], 0],
    },
    aspect,
  );
}

// ---------- Gestos ----------

export const TAP_MAX_MOVE_PX = 8;
export const TAP_MAX_MS = 450;

/** Un toque es corto y casi no se mueve; lo demás es arrastre y no selecciona. */
export function isTap(dx: number, dy: number, ms: number): boolean {
  return Math.hypot(dx, dy) <= TAP_MAX_MOVE_PX && ms <= TAP_MAX_MS;
}

// ---------- Textos ----------

export function labelText(muscle: MuscleId, level: MuscleLevel): { name: string; level: string } {
  return { name: MUSCLE_LABEL[muscle], level: LEVEL_WORD[level] };
}

function joinEs(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/** Resumen para `aria-label`: qué músculos se han trabajado y cuánto, del más al menos intenso. */
export function ariaSummary(levels: MuscleLevels | null | undefined): string {
  const full = fullLevels(levels);
  const parts: string[] = [];
  for (const lvl of [3, 2, 1] as const) {
    const names = MUSCLES.filter((m) => full[m] === lvl).map((m) => MUSCLE_LABEL[m].toLowerCase());
    if (names.length) parts.push(`${LEVEL_WORD[lvl].toLowerCase()}: ${joinEs(names)}`);
  }
  if (!parts.length) return 'Cuerpo en 3D. Ningún músculo trabajado.';
  return `Cuerpo en 3D con los músculos trabajados. ${parts.map((p) => p[0]!.toUpperCase() + p.slice(1)).join('. ')}.`;
}

// ---------- Partes de un músculo sobre el modelo ----------

/**
 * Cómo se reparte un músculo en partes sobre el modelo 3D. Las fibras de estos músculos no van en franjas rectas: salen
 * en abanico de un hueso ancho y se juntan en un punto (el pectoral, en el brazo junto a la axila; el deltoides, a media
 * altura del brazo; los glúteos medio y menor, en el saliente lateral del fémur). El reparto sigue ese abanico.
 *
 * Cada punto del músculo se mide dentro de su caja como q = (m, y, z), de 0 a 1: m = de la línea media hacia fuera
 * (igual en los dos lados), y = de abajo arriba, z = de atrás adelante. Su posición en el abanico es
 * t = 0,5 + gain · num(q) / den(q), con num y den lineales en q ([m, y, z, término fijo]): num mide lo lejos que cae
 * del eje del abanico y den, lo lejos que está del punto donde se juntan las fibras (con den = 1 son franjas rectas).
 * `cuts` parte t en las `parts` (de menor a mayor t) y `anchors` da un punto de cada parte donde enganchar su etiqueta.
 * `view`: desde dónde se ven todas a la vez (`side` = la cámara se va al costado).
 */
export type PartLine = [m: number, y: number, z: number, k: number];
export interface PartBands {
  num: PartLine; den: PartLine; gain: number; cuts: number[]; parts: MusclePartId[]; anchors: [number, number, number][]; view: 'front' | 'side';
  /** Parte que no sale del abanico sino de estar más allá de `m` hacia fuera (los oblicuos, a los lados del recto). */
  outer?: { m: number; index: number };
  /**
   * Parte profunda, que no tiene franja propia (va debajo de las demás): se pinta como una faja rayada entre dos
   * alturas (y, de 0 a 1 en la caja del músculo), encima de las partes de la superficie, y lleva su etiqueta.
   */
  deep?: { part: MusclePartId; y: [number, number]; anchor: [number, number, number] };
}
/** Las partes que se enseñan de un músculo, en el orden de sus etiquetas: las de la superficie y, al final, la profunda. */
export const bandParts = (b: PartBands): MusclePartId[] => (b.deep ? [...b.parts, b.deep.part] : b.parts);
export const PART_BANDS: Partial<Record<MuscleId, PartBands>> = {
  // Pectoral: del esternón y la clavícula hacia la axila. Arriba, las fibras bajan desde la clavícula; abajo, suben desde las costillas.
  pecho: { num: [0, 1, 0, -0.55], den: [-1, 0, 0, 1.1], gain: 1, cuts: [0.36, 0.64], view: 'front',
    parts: ['pecho.inferior', 'pecho.medio', 'pecho.superior'], anchors: [[0.4, 0.18, 0.5], [0.35, 0.55, 0.5], [0.4, 0.88, 0.5]] },
  // Deltoides: tres haces (detrás, lado, delante) que bajan y se juntan a media altura del brazo.
  hombros: { num: [0, 0, 1, -0.5], den: [0, 1, 0, 0.25], gain: 1.25, cuts: [0.36, 0.64], view: 'side',
    parts: ['hombros.posterior', 'hombros.lateral', 'hombros.anterior'], anchors: [[1, 0.75, 0.15], [1, 0.75, 0.5], [1, 0.75, 0.85]] },
  // Glúteos, vistos por detrás: el mayor cruza en diagonal del sacro al lateral del muslo (la nalga); el medio es un
  // abanico que baja de la cresta de la cadera al saliente del fémur; el menor va debajo del medio, lo más hacia fuera.
  gluteos: { num: [0, 1, 0, -0.45], den: [-1, 0, 0, 1.05], gain: 0.4, cuts: [0.66, 0.8], view: 'front',
    parts: ['gluteos.mayor', 'gluteos.medio', 'gluteos.menor'], anchors: [[0.4, 0.3, 0.5], [0.5, 0.76, 0.5], [0.6, 0.88, 0.5]] },
  // Abdominales: el recto (columna central) se parte por el ombligo; a los lados, más allá de su borde, los oblicuos.
  abdominales: { num: [0, 1, 0, -0.5], den: [0, 0, 0, 1], gain: 1, cuts: [0.42], view: 'front', outer: { m: 0.5, index: 2 },
    parts: ['abdominales.inferior', 'abdominales.superior', 'abdominales.oblicuos'], anchors: [[0.2, 0.2, 0.5], [0.2, 0.7, 0.5], [0.8, 0.62, 0.5]],
    // El core (transverso) va debajo de todo: una faja a la altura de la cintura, de las costillas a la cadera.
    deep: { part: 'abdominales.profundo', y: [0.14, 0.56], anchor: [0.62, 0.36, 0.5] } },
  // Cuádriceps, de frente: franjas de dentro afuera. La lágrima (vasto interno), el recto femoral en el centro y el
  // vasto externo por la cara de fuera. El vasto intermedio va debajo del recto y no se ve.
  cuadriceps: { num: [1, 0, 0, -0.5], den: [0, 0, 0, 1], gain: 1, cuts: [0.42, 0.68], view: 'front',
    parts: ['cuadriceps.interno', 'cuadriceps.recto', 'cuadriceps.lateral'], anchors: [[0.25, 0.3, 0.5], [0.55, 0.62, 0.5], [0.88, 0.5, 0.5]] },
  // Trapecio (Johnson y cols., 1994): tres haces que van de la columna al hombro; los de arriba bajan hacia la clavícula,
  // los del medio van horizontales al acromion y los de abajo suben desde media espalda a la espina del omóplato.
  trapecio: { num: [0, 1, 0, -0.8], den: [-1, 0, 0, 1.1], gain: 1, cuts: [0.23, 0.5], view: 'front',
    parts: ['trapecio.inferior', 'trapecio.medio', 'trapecio.superior'], anchors: [[0.15, 0.2, 0.5], [0.3, 0.68, 0.5], [0.5, 0.93, 0.5]] },
  // Cuello: franjas rectas de la nuca a la garganta.
  cuello: { num: [0, 0, 1, -0.5], den: [0, 0, 0, 1], gain: 1, cuts: [0.36, 0.64], view: 'side',
    parts: ['cuello.detras', 'cuello.lados', 'cuello.delante'], anchors: [[0.6, 0.5, 0.15], [0.6, 0.5, 0.5], [0.6, 0.5, 0.85]] },
};

/** Posición de un punto q = (m, y, z) en el abanico de un músculo (0-1). Es la misma cuenta que hace el sombreador. */
export function partT(b: Pick<PartBands, 'num' | 'den' | 'gain'>, q: readonly [number, number, number]): number {
  const line = (l: PartLine) => l[0] * q[0] + l[1] * q[1] + l[2] * q[2] + l[3];
  return Math.min(1, Math.max(0, 0.5 + (b.gain * line(b.num)) / Math.max(line(b.den), 0.05)));
}

/** Partes que no están en la superficie del modelo: no tienen franja propia ni se eligen tocando; se pintan como faja (`deep`). */
export const DEEP_PARTS: ReadonlySet<MusclePartId> = new Set<MusclePartId>(['abdominales.profundo']);

/** Índice de la parte (en `parts`) en la que cae un punto q = (m, y, z) del músculo. */
export function partIndex(b: PartBands, q: readonly [number, number, number]): number {
  if (b.outer && q[0] > b.outer.m) return b.outer.index;
  return Math.min(b.parts.length - 1 - (b.outer ? 1 : 0), bandOf(partT(b, q), b.cuts));
}

/** En qué franja cae un punto (t = 0-1 a lo largo del eje). */
export function bandOf(t: number, cuts: readonly number[]): number {
  return cuts.filter((c) => t >= c).length;
}

/** Centro de cada franja (0-1), para anclar su etiqueta. */
export function bandCenters(cuts: readonly number[]): number[] {
  const edges = [0, ...cuts, 1];
  return edges.slice(0, -1).map((a, i) => (a + edges[i + 1]!) / 2);
}

/**
 * Reparte en columna unas etiquetas que quieren estar a la altura `wanted` (px): conserva el orden, deja `gap` entre
 * ellas, las centra sobre lo que señalan y no las saca de [min, max]. Devuelve la altura de cada una, en el orden de entrada.
 */
export function stackLabels(wanted: readonly number[], gap: number, min: number, max: number): number[] {
  const order = wanted.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y || a.i - b.i);
  const ys = order.map((o) => o.y);
  for (let k = 1; k < ys.length; k++) ys[k] = Math.max(ys[k]!, ys[k - 1]! + gap);
  const mean = (list: readonly number[]) => list.reduce((s, x) => s + x, 0) / Math.max(1, list.length);
  let shift = mean(order.map((o) => o.y)) - mean(ys);
  if (ys.length) shift = Math.min(max - ys[ys.length - 1]!, Math.max(min - ys[0]!, shift));
  const out: number[] = [];
  order.forEach((o, k) => { out[o.i] = ys[k]! + shift; });
  return out;
}
