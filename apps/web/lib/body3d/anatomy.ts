// Anatomía del cuerpo 3D como DATOS (sin three): los «lofts» de la base (torso, cabeza, brazos, piernas, pies) y los
// músculos como parches que se apoyan sobre esos lofts. La geometría la genera `mesh.ts` a partir de esto.
//
// Sistema: metros, Y arriba, Z hacia delante (la figura mira a +Z), altura 1,80 (≈ 7,5 cabezas de 0,24).
// Se modela el lado +X (el izquierdo de la figura) y se espeja. Ángulos alrededor de un loft, en grados:
// 0 = hacia fuera (lateral), 90 = delante, 180 = hacia dentro (medial), -90 = detrás.
import type { MuscleId } from '@nutrition/shared';

/** Sección de un loft: [estación, x, y, z, radio fuera, radio dentro, radio delante, radio detrás]. */
export type LoftKey = [number, number, number, number, number, number, number, number];

export interface LoftSpec {
  id: string;
  /** `vertical`: secciones horizontales (la estación es la altura Y). `curved`: secciones perpendiculares al eje. */
  mode: 'vertical' | 'curved';
  /** Solo `curved`: hacia dónde mira el ángulo 90 (por defecto +Z). */
  ref?: [number, number, number];
  keys: LoftKey[];
  /** Longitud (en estación) del cierre redondeado en cada extremo; 0 = abierto. */
  capStart?: number;
  capEnd?: number;
  /** Exponente de superelipse: 2 = elipse, mayor = más cuadrado. */
  squareness?: number;
  segA: number;
  segS: number;
  /** true = existe a ambos lados (se espeja); false = pieza central. */
  mirror: boolean;
}

/** Fila de un parche: [estación, ángulo inicial, ángulo final] (grados). El parche cubre ese arco a esa altura. */
export type PatchRow = [number, number, number];

export interface PatchSpec {
  /** Nombre anatómico de la pieza (sin lado). */
  id: string;
  /** Grupo muscular al que pertenece; null = relieve de la base (no seleccionable). */
  muscle: MuscleId | null;
  loft: string;
  rows: PatchRow[];
  /** Grosor máximo en el vientre, en metros. */
  thick: number;
  /** Dureza del borde a lo ancho (menor = borde más vertical, músculo más «lleno»). */
  edge?: number;
  /** Ídem a lo largo. */
  edgeLong?: number;
  /** Posición del vientre a lo largo (0-1; 0,5 = centrado). */
  belly?: number;
  /** Posición del vientre a lo ancho (0-1). */
  bellyAcross?: number;
  /** Dirección de las fibras: a lo largo del parche (por defecto) o cruzadas (pectoral, trapecio, glúteo…). */
  fibres?: 'along' | 'across';
  /** Resolución [a lo ancho, a lo largo]. */
  res?: [number, number];
}

// ---------- Base ----------

const torso: LoftSpec = {
  id: 'torso', mode: 'vertical', mirror: false, squareness: 2.35, segA: 64, segS: 58, capStart: 0.05,
  keys: [
    //  y      x  y      z       rx     rx     delante detrás
    [0.832, 0, 0.832, -0.004, 0.09, 0.09, 0.07, 0.09],
    [0.88, 0, 0.88, -0.004, 0.15, 0.15, 0.094, 0.106],
    [0.94, 0, 0.94, -0.004, 0.162, 0.162, 0.098, 0.112],
    [1.02, 0, 1.02, 0.004, 0.152, 0.152, 0.1, 0.096],
    [1.12, 0, 1.12, 0.014, 0.134, 0.134, 0.098, 0.086],
    [1.22, 0, 1.22, 0.012, 0.148, 0.148, 0.108, 0.098],
    [1.32, 0, 1.32, 0.006, 0.165, 0.165, 0.12, 0.112],
    [1.4, 0, 1.4, 0.0, 0.166, 0.166, 0.11, 0.114],
    [1.455, 0, 1.455, -0.006, 0.142, 0.142, 0.088, 0.1],
    [1.5, 0, 1.5, -0.008, 0.09, 0.09, 0.06, 0.08],
    [1.535, 0, 1.535, -0.004, 0.06, 0.06, 0.056, 0.062],
  ],
};

const neck: LoftSpec = {
  id: 'cuello', mode: 'vertical', mirror: false, segA: 28, segS: 8,
  keys: [
    [1.47, 0, 1.47, -0.008, 0.058, 0.058, 0.054, 0.06],
    [1.55, 0, 1.55, 0.004, 0.051, 0.051, 0.051, 0.055],
    [1.63, 0, 1.63, 0.014, 0.051, 0.051, 0.054, 0.058],
  ],
};

const head: LoftSpec = {
  id: 'cabeza', mode: 'vertical', mirror: false, segA: 36, segS: 22, capStart: 0.03, capEnd: 0.085, squareness: 2.15,
  keys: [
    [1.556, 0, 1.556, 0.04, 0.042, 0.042, 0.056, 0.03],
    [1.6, 0, 1.6, 0.028, 0.064, 0.064, 0.078, 0.058],
    [1.655, 0, 1.655, 0.02, 0.077, 0.077, 0.088, 0.088],
    [1.715, 0, 1.715, 0.014, 0.081, 0.081, 0.09, 0.104],
    [1.765, 0, 1.765, 0.012, 0.078, 0.078, 0.086, 0.1],
    [1.8, 0, 1.8, 0.01, 0.066, 0.066, 0.072, 0.086],
  ],
};

// Brazo: el eje nace dentro del torso (clavícula), dobla en el hombro y baja hasta la punta de los dedos.
// Estación ≈ longitud recorrida: hombro 0,125 · codo 0,44 · muñeca 0,70 · dedos 0,90.
const arm: LoftSpec = {
  id: 'brazo', mode: 'curved', mirror: true, segA: 28, segS: 72, capEnd: 0.035,
  keys: [
    //  s      x      y      z       fuera  dentro delante detrás
    [0.0, 0.07, 1.452, -0.012, 0.034, 0.04, 0.05, 0.054],
    [0.07, 0.138, 1.45, -0.012, 0.04, 0.05, 0.058, 0.06],
    [0.125, 0.188, 1.428, -0.01, 0.055, 0.056, 0.062, 0.064],
    [0.19, 0.214, 1.37, -0.008, 0.054, 0.052, 0.058, 0.06],
    [0.3, 0.24, 1.265, -0.004, 0.049, 0.048, 0.055, 0.055],
    [0.4, 0.264, 1.165, 0.0, 0.043, 0.042, 0.045, 0.046],
    [0.44, 0.274, 1.125, 0.003, 0.042, 0.04, 0.043, 0.045],
    [0.5, 0.288, 1.068, 0.012, 0.047, 0.044, 0.045, 0.044],
    [0.6, 0.308, 0.974, 0.03, 0.037, 0.036, 0.037, 0.035],
    [0.7, 0.326, 0.884, 0.048, 0.024, 0.024, 0.032, 0.03],
    [0.745, 0.334, 0.842, 0.057, 0.017, 0.021, 0.046, 0.039],
    [0.8, 0.342, 0.79, 0.067, 0.016, 0.02, 0.048, 0.041],
    [0.86, 0.347, 0.732, 0.082, 0.013, 0.017, 0.042, 0.035],
    [0.9, 0.346, 0.696, 0.096, 0.011, 0.014, 0.034, 0.029],
  ],
};

const thumb: LoftSpec = {
  id: 'pulgar', mode: 'curved', mirror: true, segA: 10, segS: 8, capEnd: 0.02, capStart: 0.02,
  keys: [
    [0.0, 0.332, 0.85, 0.082, 0.014, 0.015, 0.017, 0.017],
    [0.045, 0.335, 0.812, 0.106, 0.013, 0.014, 0.015, 0.015],
    [0.095, 0.337, 0.768, 0.12, 0.01, 0.011, 0.012, 0.012],
  ],
};

const leg: LoftSpec = {
  id: 'pierna', mode: 'vertical', mirror: true, segA: 32, segS: 64,
  keys: [
    //  y      x      y     z       fuera  dentro delante detrás
    [0.03, 0.078, 0.03, -0.01, 0.033, 0.031, 0.038, 0.042],
    [0.08, 0.078, 0.08, -0.01, 0.031, 0.03, 0.035, 0.038],
    [0.14, 0.079, 0.14, -0.01, 0.032, 0.031, 0.035, 0.037],
    [0.25, 0.082, 0.25, -0.012, 0.044, 0.041, 0.041, 0.048],
    [0.36, 0.085, 0.36, -0.012, 0.06, 0.055, 0.047, 0.062],
    [0.44, 0.087, 0.44, -0.004, 0.054, 0.051, 0.05, 0.054],
    [0.5, 0.089, 0.5, 0.006, 0.056, 0.053, 0.058, 0.05],
    [0.58, 0.092, 0.58, 0.01, 0.061, 0.058, 0.066, 0.06],
    [0.7, 0.097, 0.7, 0.014, 0.076, 0.074, 0.088, 0.08],
    [0.84, 0.1, 0.84, 0.008, 0.086, 0.097, 0.094, 0.092],
    [0.92, 0.098, 0.92, 0.0, 0.08, 0.09, 0.088, 0.09],
    [1.0, 0.095, 1.0, 0.0, 0.058, 0.06, 0.06, 0.06],
  ],
};

// Pie: eje hacia delante; el ángulo 90 mira hacia arriba (empeine) y -90 a la planta.
const foot: LoftSpec = {
  id: 'pie', mode: 'curved', ref: [0, 1, 0], mirror: true, segA: 18, segS: 18, capStart: 0.035, capEnd: 0.05, squareness: 2.4,
  keys: [
    [-0.072, 0.077, 0.034, -0.072, 0.028, 0.027, 0.03, 0.03],
    [-0.01, 0.078, 0.04, -0.01, 0.034, 0.032, 0.048, 0.037],
    [0.07, 0.082, 0.032, 0.07, 0.042, 0.037, 0.036, 0.03],
    [0.145, 0.087, 0.024, 0.145, 0.05, 0.042, 0.023, 0.022],
    [0.215, 0.09, 0.018, 0.215, 0.044, 0.038, 0.016, 0.016],
  ],
};

export const LOFTS: LoftSpec[] = [torso, neck, head, arm, thumb, leg, foot];

// ---------- Músculos ----------

export const PATCHES: PatchSpec[] = [
  // Pecho: un abanico por lado, con el borde inferior curvo y el vientre bajo; encima, la porción clavicular.
  { id: 'pectoral mayor', muscle: 'pecho', loft: 'torso', thick: 0.024, belly: 0.36, bellyAcross: 0.46, edge: 0.6, edgeLong: 0.55, fibres: 'across', res: [18, 20],
    rows: [[1.24, 58, 78], [1.262, 45, 86], [1.3, 33, 87.6], [1.345, 23, 87.6], [1.385, 13, 87.6], [1.42, 9, 87], [1.444, 26, 84]] },
  { id: 'pectoral clavicular', muscle: 'pecho', loft: 'torso', thick: 0.009, edge: 0.9, edgeLong: 0.9, belly: 0.6, fibres: 'across', res: [14, 8],
    rows: [[1.365, 30, 84], [1.41, 26, 86.5], [1.446, 34, 85], [1.462, 48, 80]] },

  // Abdominales: recto en cuatro pisos por lado y oblicuo.
  { id: 'recto abdominal 1', muscle: 'abdominales', loft: 'torso', thick: 0.012, edge: 0.45, edgeLong: 0.45, res: [8, 8],
    rows: [[1.176, 67, 88.6], [1.232, 64, 88.6]] },
  { id: 'recto abdominal 2', muscle: 'abdominales', loft: 'torso', thick: 0.012, edge: 0.45, edgeLong: 0.45, res: [8, 8],
    rows: [[1.116, 69, 88.6], [1.172, 67, 88.6]] },
  { id: 'recto abdominal 3', muscle: 'abdominales', loft: 'torso', thick: 0.012, edge: 0.45, edgeLong: 0.45, res: [8, 8],
    rows: [[1.056, 71, 88.6], [1.112, 69, 88.6]] },
  { id: 'recto abdominal 4', muscle: 'abdominales', loft: 'torso', thick: 0.011, edge: 0.45, edgeLong: 0.5, belly: 0.64, res: [8, 12],
    rows: [[0.925, 79, 88.8], [0.98, 74, 88.6], [1.052, 71, 88.6]] },
  { id: 'oblicuo', muscle: 'abdominales', loft: 'torso', thick: 0.009, edge: 0.8, edgeLong: 0.7, fibres: 'across', res: [12, 16],
    rows: [[0.975, 36, 60], [1.03, 12, 66], [1.1, 2, 65], [1.17, 4, 62], [1.228, 16, 56]] },

  // Espalda: trapecio (rombo sobre la columna + cresta hacia el hombro), dorsal en V y erectores.
  { id: 'trapecio medio', muscle: 'trapecio', loft: 'torso', thick: 0.017, belly: 0.66, bellyAcross: 0.45, fibres: 'across', res: [14, 18],
    rows: [[1.2, -89, -86], [1.28, -89, -77], [1.36, -89, -62], [1.42, -89, -38], [1.46, -89, -14], [1.5, -89, 12], [1.532, -89, 8]] },
  { id: 'trapecio superior', muscle: 'trapecio', loft: 'brazo', thick: 0.015, res: [12, 10],
    rows: [[0.0, -95, 38], [0.05, -95, 34], [0.095, -80, 20], [0.118, -55, 8]] },
  { id: 'dorsal ancho', muscle: 'dorsales', loft: 'torso', thick: 0.026, belly: 0.62, bellyAcross: 0.55, fibres: 'across', res: [16, 20],
    rows: [[1.06, -72, -58], [1.13, -76, -34], [1.21, -77, -8], [1.29, -74, 6], [1.36, -60, 13], [1.405, -36, 17]] },
  { id: 'erector espinal', muscle: 'lumbares', loft: 'torso', thick: 0.015, res: [8, 16],
    rows: [[0.975, -86, -78], [1.02, -88.6, -68], [1.1, -88.6, -72], [1.17, -88.6, -78], [1.215, -88.6, -84]] },

  // Glúteos.
  { id: 'gluteo mayor', muscle: 'gluteos', loft: 'torso', thick: 0.026, belly: 0.45, bellyAcross: 0.5, fibres: 'across', res: [16, 16],
    rows: [[0.852, -78, -44], [0.875, -88, -22], [0.93, -88.6, -10], [0.985, -86, -12], [1.02, -76, -24]] },
  { id: 'gluteo medio', muscle: 'gluteos', loft: 'torso', thick: 0.013, edge: 0.75, res: [10, 10],
    rows: [[0.925, -26, 10], [0.985, -34, 18], [1.035, -40, 6]] },

  // Hombro: tres cabezas del deltoides, de la clavícula y la espina a la inserción lateral del brazo.
  { id: 'deltoides medio', muscle: 'hombros', loft: 'brazo', thick: 0.02, belly: 0.4, res: [12, 16],
    rows: [[0.08, -28, 28], [0.13, -35, 35], [0.2, -27, 27], [0.272, -7, 7]] },
  { id: 'deltoides anterior', muscle: 'hombros', loft: 'brazo', thick: 0.021, belly: 0.4, res: [12, 16],
    rows: [[0.078, 26, 86], [0.13, 29, 108], [0.2, 22, 84], [0.266, 6, 30]] },
  { id: 'deltoides posterior', muscle: 'hombros', loft: 'brazo', thick: 0.021, belly: 0.4, res: [12, 16],
    rows: [[0.088, -86, -26], [0.13, -108, -29], [0.2, -84, -22], [0.266, -30, -6]] },

  // Brazo.
  { id: 'biceps', muscle: 'biceps', loft: 'brazo', thick: 0.022, belly: 0.5, res: [12, 18],
    rows: [[0.2, 78, 124], [0.26, 50, 146], [0.33, 50, 146], [0.395, 70, 128], [0.435, 88, 114]] },
  { id: 'triceps lateral', muscle: 'triceps', loft: 'brazo', thick: 0.018, belly: 0.42, res: [10, 16],
    rows: [[0.215, -72, -34], [0.27, -90, -12], [0.34, -88, -18], [0.41, -86, -50]] },
  { id: 'triceps largo', muscle: 'triceps', loft: 'brazo', thick: 0.02, belly: 0.45, res: [10, 16],
    rows: [[0.2, -146, -100], [0.27, -164, -88], [0.34, -156, -86], [0.41, -122, -86]] },
  { id: 'extensores del antebrazo', muscle: 'antebrazos', loft: 'brazo', thick: 0.013, belly: 0.3, res: [12, 16],
    rows: [[0.405, -30, 30], [0.47, -84, 56], [0.56, -78, 46], [0.675, -52, 22]] },
  { id: 'flexores del antebrazo', muscle: 'antebrazos', loft: 'brazo', thick: 0.013, belly: 0.3, res: [12, 16],
    rows: [[0.45, 130, 200], [0.49, 96, 236], [0.57, 104, 228], [0.675, 132, 200]] },

  // Muslo: cuádriceps (vasto externo, recto femoral, vasto interno en lágrima) e isquiotibiales.
  { id: 'recto femoral', muscle: 'cuadriceps', loft: 'pierna', thick: 0.018, belly: 0.5, res: [10, 20],
    rows: [[0.905, 74, 98], [0.84, 64, 108], [0.72, 62, 112], [0.61, 70, 108], [0.55, 82, 100]] },
  { id: 'vasto externo', muscle: 'cuadriceps', loft: 'pierna', thick: 0.018, belly: 0.5, res: [12, 20],
    rows: [[0.87, 14, 60], [0.8, -2, 66], [0.7, -10, 66], [0.6, 4, 72], [0.535, 36, 80]] },
  { id: 'vasto interno', muscle: 'cuadriceps', loft: 'pierna', thick: 0.02, belly: 0.68, res: [10, 16],
    rows: [[0.8, 110, 128], [0.7, 108, 150], [0.6, 106, 160], [0.525, 110, 146]] },
  { id: 'biceps femoral', muscle: 'isquios', loft: 'pierna', thick: 0.018, belly: 0.45, res: [10, 20],
    rows: [[0.868, -80, -40], [0.8, -90, -18], [0.7, -90, -14], [0.6, -84, -24], [0.53, -58, -32]] },
  { id: 'semitendinoso', muscle: 'isquios', loft: 'pierna', thick: 0.018, belly: 0.45, res: [10, 20],
    rows: [[0.868, -140, -100], [0.8, -164, -90], [0.7, -166, -90], [0.6, -156, -96], [0.53, -144, -118]] },

  // Pantorrilla: las dos cabezas del gemelo.
  { id: 'gemelo externo', muscle: 'gemelos', loft: 'pierna', thick: 0.016, belly: 0.4, res: [10, 16],
    rows: [[0.465, -78, -44], [0.41, -90, -10], [0.34, -90, -16], [0.275, -88, -58]] },
  { id: 'gemelo interno', muscle: 'gemelos', loft: 'pierna', thick: 0.018, belly: 0.42, res: [10, 16],
    rows: [[0.465, -136, -102], [0.41, -172, -90], [0.33, -168, -90], [0.255, -124, -92]] },

  // Relieves de la base (no seleccionables): dan lectura anatómica a zonas que no están en la lista de 13 músculos.
  { id: 'aductores', muscle: null, loft: 'pierna', thick: 0.011, edge: 0.8, res: [8, 12],
    rows: [[0.875, 138, 204], [0.78, 152, 200], [0.68, 160, 198], [0.6, 166, 192]] },
  { id: 'tibial anterior', muscle: null, loft: 'pierna', thick: 0.008, edge: 0.8, res: [6, 12],
    rows: [[0.46, 36, 80], [0.38, 28, 82], [0.28, 46, 84], [0.17, 68, 88]] },
  { id: 'esternocleidomastoideo', muscle: null, loft: 'cuello', thick: 0.007, edge: 0.8, res: [6, 10],
    rows: [[1.492, 64, 84], [1.55, 30, 54], [1.612, -14, 16]] },
  { id: 'rotula', muscle: null, loft: 'pierna', thick: 0.008, edge: 0.8, res: [6, 6],
    rows: [[0.538, 72, 108], [0.5, 62, 118], [0.462, 76, 104]] },
  { id: 'nariz', muscle: null, loft: 'cabeza', thick: 0.017, edge: 0.9, belly: 0.3, res: [6, 8],
    rows: [[1.628, 80, 100], [1.65, 83, 97], [1.7, 87, 93]] },
  { id: 'oreja', muscle: null, loft: 'cabeza', thick: 0.008, edge: 0.95, edgeLong: 0.8, res: [6, 6],
    rows: [[1.642, -14, -2], [1.672, -20, 2], [1.702, -16, -2]] },
];
