// Lógica pura del cuerpo 3D (sin three ni DOM): niveles, rampa de color, límites y encuadres de cámara, distinción
// toque/arrastre y textos accesibles. La usan la escena (`scene.ts`), el envoltorio React (`Body3D.tsx`) y los tests.
import { MUSCLES, MUSCLE_LABEL, type MuscleId } from '@nutrition/shared';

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

/** Los 13 músculos con su nivel, rellenando con 0 los que no vengan. */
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

/** Rampa por nivel en sRGB: neutro acero → ámbar → naranja → rojo (el rojo es el `--move` de la app). */
export const LEVEL_RAMP: [RGB, RGB, RGB, RGB] = [
  [0.33, 0.41, 0.53], // 0 · neutro frío: se separa de la piel holograma sin competir con los trabajados
  [0.98, 0.76, 0.24], // 1 · ámbar
  [0.98, 0.47, 0.13], // 2 · naranja
  [0.95, 0.2, 0.2], // 3 · rojo intenso
];

/**
 * Color (sRGB 0-1) de un nivel, admitiendo niveles fraccionarios para la transición animada.
 * `top` sustituye al rojo del nivel 3 (el token `--move` leído del CSS).
 */
export function levelColor(level: number, top?: RGB | null): RGB {
  const l = Math.min(3, Math.max(0, level));
  const i = Math.min(2, Math.floor(l));
  const f = l - i;
  const stop = (k: number): RGB => (k === 3 && top ? top : LEVEL_RAMP[k as 0 | 1 | 2 | 3]);
  const a = stop(i);
  const b = stop(i + 1);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

/** Emisivo por nivel (0-1): crece con el nivel para que 1, 2 y 3 se distingan también por brillo. */
export function levelGlow(level: number): number {
  const l = Math.min(3, Math.max(0, level));
  const stops = [0, 0.1, 0.24, 0.5];
  const i = Math.min(2, Math.floor(l));
  return stops[i]! + (stops[i + 1]! - stops[i]!) * (l - i);
}

/** Hinchazón por nivel, en metros sobre la normal en el vientre del músculo (≈ +2-5 % de grosor aparente). */
export function levelSwell(level: number): number {
  return (Math.min(3, Math.max(0, level)) / 3) * 0.006;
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
  maxRadiusFactor: 1.2,
  target: { x: [-0.42, 0.42], y: [0.02, 1.82], z: [-0.2, 0.2] },
} as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Distancia a la que cabe una caja de media altura `halfH` y media anchura `halfW` con ese campo de visión y aspecto. */
export function fitRadius(halfH: number, halfW: number, aspect: number, fovDeg = FOV_DEG): number {
  const t = Math.tan((fovDeg * Math.PI) / 360);
  return Math.max(halfH / t, halfW / (t * Math.max(0.1, aspect)));
}

/** Vista completa del cuerpo para un aspecto dado. */
export function homeView(aspect: number, azimuth = 0): OrbitState {
  return { azimuth, polar: (84 * Math.PI) / 180, radius: fitRadius(1.0, 0.5, aspect) + 0.15, target: [0, 0.9, 0] };
}

/** Aplica los límites de inclinación, zoom y desplazamiento. El giro horizontal es libre. */
export function clampOrbit(s: OrbitState, aspect: number): OrbitState {
  const maxRadius = homeView(aspect).radius * CAMERA_LIMITS.maxRadiusFactor;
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
  gemelos: Math.PI,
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
