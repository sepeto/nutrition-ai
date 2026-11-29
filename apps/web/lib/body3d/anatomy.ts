// Anatomía del cuerpo 3D como DATOS (sin three): los «lofts» de la base (torso, cabeza, brazos, piernas, pies) y los
// músculos como parches que se apoyan sobre esos lofts. La geometría la genera `mesh.ts` a partir de esto.
//
// Sistema: metros, Y arriba, Z hacia delante (la figura mira a +Z), altura 1,78.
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
  /**
   * Anchura del borde fundido a lo ancho, como fracción de la media anchura (0,15 = canto vivo; 1 = cúpula).
   * Con dos valores, uno por borde: [lado del ángulo inicial, lado del ángulo final].
   */
  edge?: number | [number, number];
  /** Ídem a lo largo: [primera fila, última fila]. */
  edgeLong?: number | [number, number];
  /** Cuánto sobresale el vientre sobre la meseta (0 = lámina plana; 1 = todo cúpula). Por defecto 0,4. */
  crown?: number;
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
// Proporciones atléticas: hombros anchos (0,21 de semianchura), cintura 0,145, muslo y gemelo llenos, cabeza pequeña y lisa.

const torso: LoftSpec = {
  id: 'torso', mode: 'vertical', mirror: false, squareness: 2.35, segA: 64, segS: 58, capStart: 0.05,
  keys: [
    //  y      x  y      z       rx     rx     delante detrás
    [0.832, 0, 0.832, -0.004, 0.095, 0.095, 0.074, 0.094],
    [0.88, 0, 0.88, -0.004, 0.184, 0.184, 0.098, 0.112],
    [0.94, 0, 0.94, -0.004, 0.186, 0.186, 0.102, 0.118],
    [1.02, 0, 1.02, 0.004, 0.166, 0.166, 0.103, 0.1],
    [1.12, 0, 1.12, 0.014, 0.145, 0.145, 0.1, 0.088],
    [1.22, 0, 1.22, 0.012, 0.16, 0.16, 0.112, 0.1],
    [1.32, 0, 1.32, 0.006, 0.186, 0.186, 0.126, 0.116],
    [1.4, 0, 1.4, 0.0, 0.19, 0.19, 0.116, 0.118],
    [1.455, 0, 1.455, -0.006, 0.16, 0.16, 0.09, 0.102],
    [1.5, 0, 1.5, -0.008, 0.1, 0.1, 0.062, 0.082],
    [1.535, 0, 1.535, -0.004, 0.068, 0.068, 0.058, 0.064],
  ],
};

const neck: LoftSpec = {
  id: 'cuello', mode: 'vertical', mirror: false, segA: 28, segS: 8,
  keys: [
    [1.47, 0, 1.47, -0.008, 0.066, 0.066, 0.058, 0.064],
    [1.55, 0, 1.55, 0.004, 0.058, 0.058, 0.054, 0.058],
    [1.63, 0, 1.63, 0.012, 0.056, 0.056, 0.055, 0.058],
  ],
};

// Cabeza lisa, sin rasgos (el visor luminoso lo pinta el shader de la piel).
const head: LoftSpec = {
  id: 'cabeza', mode: 'vertical', mirror: false, segA: 36, segS: 22, capStart: 0.028, capEnd: 0.078, squareness: 2.15,
  keys: [
    [1.556, 0, 1.556, 0.036, 0.039, 0.039, 0.052, 0.028],
    [1.597, 0, 1.597, 0.026, 0.059, 0.059, 0.072, 0.053],
    [1.647, 0, 1.647, 0.018, 0.071, 0.071, 0.081, 0.081],
    [1.702, 0, 1.702, 0.013, 0.0745, 0.0745, 0.083, 0.096],
    [1.748, 0, 1.748, 0.011, 0.072, 0.072, 0.079, 0.092],
    [1.78, 0, 1.78, 0.009, 0.061, 0.061, 0.066, 0.079],
  ],
};

// Brazo: el eje nace dentro del torso (clavícula), dobla en el hombro y baja hasta la punta de los dedos.
// Estación ≈ longitud recorrida: hombro 0,125 · codo 0,44 · muñeca 0,70 · dedos 0,90.
const arm: LoftSpec = {
  id: 'brazo', mode: 'curved', mirror: true, segA: 28, segS: 72, capEnd: 0.035,
  keys: [
    //  s      x      y      z       fuera  dentro delante detrás
    [0.0, 0.07, 1.452, -0.012, 0.034, 0.04, 0.05, 0.054],
    [0.07, 0.15, 1.45, -0.012, 0.042, 0.05, 0.058, 0.06],
    [0.125, 0.208, 1.428, -0.01, 0.057, 0.058, 0.064, 0.066],
    [0.19, 0.234, 1.37, -0.008, 0.056, 0.054, 0.061, 0.063],
    [0.3, 0.26, 1.265, -0.004, 0.052, 0.05, 0.058, 0.058],
    [0.4, 0.284, 1.165, 0.0, 0.045, 0.044, 0.047, 0.048],
    [0.44, 0.294, 1.125, 0.003, 0.043, 0.041, 0.044, 0.046],
    [0.5, 0.308, 1.068, 0.012, 0.048, 0.045, 0.046, 0.045],
    [0.6, 0.328, 0.974, 0.03, 0.038, 0.037, 0.038, 0.036],
    [0.7, 0.346, 0.884, 0.048, 0.025, 0.025, 0.031, 0.029],
    [0.75, 0.354, 0.838, 0.058, 0.018, 0.02, 0.04, 0.036],
    [0.81, 0.361, 0.782, 0.07, 0.017, 0.019, 0.042, 0.037],
    [0.86, 0.365, 0.734, 0.083, 0.015, 0.017, 0.038, 0.033],
    [0.9, 0.365, 0.697, 0.096, 0.012, 0.014, 0.03, 0.026],
  ],
};

const leg: LoftSpec = {
  id: 'pierna', mode: 'vertical', mirror: true, segA: 32, segS: 64,
  keys: [
    //  y      x      y     z       fuera  dentro delante detrás
    [0.03, 0.082, 0.03, -0.01, 0.033, 0.031, 0.038, 0.042],
    [0.08, 0.082, 0.08, -0.01, 0.032, 0.031, 0.036, 0.039],
    [0.14, 0.083, 0.14, -0.01, 0.034, 0.033, 0.037, 0.039],
    [0.25, 0.087, 0.25, -0.012, 0.049, 0.046, 0.045, 0.054],
    [0.36, 0.091, 0.36, -0.012, 0.067, 0.061, 0.052, 0.07],
    [0.44, 0.093, 0.44, -0.004, 0.06, 0.056, 0.055, 0.061],
    [0.5, 0.095, 0.5, 0.006, 0.058, 0.055, 0.06, 0.052],
    [0.58, 0.098, 0.58, 0.01, 0.068, 0.064, 0.073, 0.066],
    [0.7, 0.104, 0.7, 0.014, 0.086, 0.083, 0.1, 0.09],
    [0.84, 0.108, 0.84, 0.008, 0.097, 0.104, 0.107, 0.104],
    [0.92, 0.106, 0.92, 0.0, 0.09, 0.098, 0.098, 0.1],
    [1.0, 0.1, 1.0, 0.0, 0.06, 0.062, 0.062, 0.062],
  ],
};

// Pie: eje hacia delante; el ángulo 90 mira hacia arriba (empeine) y -90 a la planta.
const foot: LoftSpec = {
  id: 'pie', mode: 'curved', ref: [0, 1, 0], mirror: true, segA: 18, segS: 18, capStart: 0.035, capEnd: 0.05, squareness: 2.4,
  keys: [
    [-0.08, 0.081, 0.034, -0.08, 0.029, 0.028, 0.03, 0.03],
    [-0.01, 0.082, 0.04, -0.01, 0.035, 0.033, 0.05, 0.037],
    [0.09, 0.086, 0.032, 0.09, 0.044, 0.038, 0.037, 0.03],
    [0.175, 0.091, 0.025, 0.175, 0.051, 0.043, 0.026, 0.023],
    [0.25, 0.094, 0.019, 0.25, 0.045, 0.039, 0.017, 0.017],
  ],
};

export const LOFTS: LoftSpec[] = [torso, neck, head, arm, leg, foot];

// ---------- Músculos ----------
// Los parches vecinos se solapan 2-4° por el borde (que va hundido bajo la piel): entre dos músculos queda un surco,
// no una franja de piel.

export const PATCHES: PatchSpec[] = [
  // Pecho: un abanico por lado, del esternón (canto vivo) a la axila (se mete bajo el deltoides), con el borde inferior curvo.
  { id: 'pectoral mayor', muscle: 'pecho', loft: 'torso', thick: 0.015, belly: 0.4, bellyAcross: 0.5, edge: [0.3, 0.09], edgeLong: [0.4, 0.3], fibres: 'across', res: [20, 22],
    rows: [[1.236, 50, 80], [1.26, 34, 87.5], [1.3, 18, 89.3], [1.35, 6, 89.3], [1.4, -4, 89.3], [1.44, 0, 88.8], [1.468, 30, 85]] },

  // Abdominales: recto en cuatro pisos por lado (se tocan: surcos, no huecos) y oblicuo hasta el borde del pectoral.
  { id: 'recto abdominal 1', muscle: 'abdominales', loft: 'torso', thick: 0.008, edge: [0.45, 0.2], edgeLong: 0.5, crown: 0.3, res: [12, 12],
    rows: [[1.172, 63, 89.3], [1.238, 60, 89.3]] },
  { id: 'recto abdominal 2', muscle: 'abdominales', loft: 'torso', thick: 0.008, edge: [0.45, 0.2], edgeLong: 0.5, crown: 0.3, res: [12, 12],
    rows: [[1.112, 65, 89.3], [1.176, 63, 89.3]] },
  { id: 'recto abdominal 3', muscle: 'abdominales', loft: 'torso', thick: 0.008, edge: [0.45, 0.2], edgeLong: 0.5, crown: 0.3, res: [12, 12],
    rows: [[1.052, 67, 89.3], [1.116, 65, 89.3]] },
  { id: 'recto abdominal 4', muscle: 'abdominales', loft: 'torso', thick: 0.0075, edge: [0.45, 0.2], edgeLong: [0.5, 0.3], belly: 0.62, crown: 0.3, res: [12, 14],
    rows: [[0.925, 80, 89.3], [0.98, 72, 89.3], [1.056, 67, 89.3]] },
  { id: 'oblicuo', muscle: 'abdominales', loft: 'torso', thick: 0.0055, edge: [0.6, 0.3], edgeLong: 0.5, crown: 0.6, fibres: 'across', res: [16, 18],
    rows: [[0.975, 10, 66], [1.03, -34, 70], [1.1, -26, 69], [1.17, -10, 67], [1.235, 4, 64], [1.268, 20, 46]] },

  // Espalda: trapecio (rombo sobre la columna, cresta hacia el hombro y subida a la nuca), dorsal en abanico de la axila
  // a la cresta ilíaca, redondo/infraespinoso tapando la escápula, y erectores cortos sobre el glúteo.
  { id: 'trapecio medio', muscle: 'trapecio', loft: 'torso', thick: 0.012, belly: 0.66, bellyAcross: 0.45, edge: [0.07, 0.4], fibres: 'across', res: [14, 20],
    rows: [[1.19, -89.4, -85], [1.27, -89.4, -74], [1.35, -89.4, -58], [1.41, -89.4, -34], [1.45, -89.4, -8], [1.492, -89.4, 14], [1.532, -89.4, 10]] },
  { id: 'trapecio superior', muscle: 'trapecio', loft: 'brazo', thick: 0.011, res: [12, 10],
    rows: [[0.0, -95, 38], [0.05, -95, 34], [0.095, -82, 22], [0.12, -58, 10]] },
  { id: 'trapecio cervical', muscle: 'cuello', loft: 'cuello', thick: 0.011, edge: [0.1, 0.6], res: [8, 8],
    rows: [[1.47, -89.4, -16], [1.55, -89.4, -36], [1.625, -89.4, -60]] },
  { id: 'dorsal ancho', muscle: 'dorsales', loft: 'torso', thick: 0.015, belly: 0.62, bellyAcross: 0.6, edge: 0.3, edgeLong: 0.3, fibres: 'across', res: [18, 22],
    rows: [[1.03, -80, -66], [1.07, -83, -44], [1.13, -84, -22], [1.2, -85, -8], [1.28, -77, 2], [1.345, -60, 8], [1.41, -36, 12]] },
  { id: 'redondo e infraespinoso', muscle: 'dorsales', loft: 'torso', thick: 0.01, edge: 0.5, fibres: 'across', res: [12, 10],
    rows: [[1.34, -56, -20], [1.385, -48, 4], [1.425, -32, 8], [1.456, -10, 6]] },
  { id: 'erector espinal', muscle: 'lumbares', loft: 'torso', thick: 0.009, edge: [0.12, 0.5], edgeLong: 0.4, res: [8, 14],
    rows: [[1.0, -89.4, -74], [1.06, -89.4, -70], [1.14, -89.4, -74], [1.25, -89.4, -83]] },

  // Glúteos: el mayor, y el medio solo por la cara posterolateral (de frente no asoma).
  { id: 'gluteo mayor', muscle: 'gluteos', loft: 'torso', thick: 0.02, belly: 0.45, bellyAcross: 0.5, edge: [0.12, 0.4], edgeLong: 0.4, fibres: 'across', res: [16, 16],
    rows: [[0.85, -80, -40], [0.875, -89, -18], [0.93, -89.3, -8], [0.985, -87, -12], [1.025, -78, -28]] },
  { id: 'gluteo medio', muscle: 'gluteos', loft: 'torso', thick: 0.006, edge: 0.8, edgeLong: 0.7, crown: 0.7, res: [10, 10],
    rows: [[0.955, -50, -6], [1.0, -56, -4], [1.06, -62, -14]] },

  // Hombro: tres cabezas del deltoides, de la clavícula y la espina a la inserción lateral del brazo.
  { id: 'deltoides medio', muscle: 'hombros', loft: 'brazo', thick: 0.014, belly: 0.4, res: [12, 16],
    rows: [[0.08, -32, 32], [0.13, -40, 40], [0.2, -33, 33], [0.276, -10, 10]] },
  { id: 'deltoides anterior', muscle: 'hombros', loft: 'brazo', thick: 0.014, belly: 0.4, res: [12, 16],
    rows: [[0.078, 22, 88], [0.13, 30, 112], [0.2, 24, 88], [0.27, 5, 34]] },
  { id: 'deltoides posterior', muscle: 'hombros', loft: 'brazo', thick: 0.014, belly: 0.4, res: [12, 16],
    rows: [[0.088, -88, -22], [0.13, -112, -30], [0.2, -88, -24], [0.27, -34, -5]] },

  // Brazo.
  { id: 'biceps', muscle: 'biceps', loft: 'brazo', thick: 0.015, belly: 0.5, res: [14, 18],
    rows: [[0.2, 66, 132], [0.26, 20, 164], [0.33, 16, 164], [0.395, 50, 142], [0.44, 84, 118]] },
  { id: 'triceps lateral', muscle: 'triceps', loft: 'brazo', thick: 0.013, belly: 0.42, res: [10, 16],
    rows: [[0.215, -80, -30], [0.27, -99, 10], [0.34, -98, 10], [0.415, -94, -40]] },
  { id: 'triceps largo', muscle: 'triceps', loft: 'brazo', thick: 0.014, belly: 0.45, res: [10, 16],
    rows: [[0.2, -150, -94], [0.27, -182, -85], [0.34, -178, -84], [0.415, -126, -82]] },
  { id: 'extensores del antebrazo', muscle: 'antebrazos', loft: 'brazo', thick: 0.01, belly: 0.3, res: [12, 16],
    rows: [[0.405, -34, 36], [0.47, -98, 76], [0.56, -94, 70], [0.68, -60, 34]] },
  { id: 'flexores del antebrazo', muscle: 'antebrazos', loft: 'brazo', thick: 0.01, belly: 0.3, res: [12, 16],
    rows: [[0.45, 124, 206], [0.49, 80, 256], [0.57, 80, 254], [0.68, 122, 212]] },

  // Muslo: cuádriceps (vasto externo, recto femoral, vasto interno en lágrima) e isquiotibiales, en lámina continua.
  { id: 'recto femoral', muscle: 'cuadriceps', loft: 'pierna', thick: 0.011, belly: 0.5, res: [10, 20],
    rows: [[0.945, 82, 94], [0.87, 60, 112], [0.72, 57, 114], [0.61, 62, 110], [0.535, 76, 102]] },
  { id: 'vasto externo', muscle: 'cuadriceps', loft: 'pierna', thick: 0.011, belly: 0.5, res: [12, 20],
    rows: [[0.935, 6, 40], [0.86, -20, 68], [0.7, -26, 67], [0.6, -16, 72], [0.525, 20, 84]] },
  { id: 'vasto interno', muscle: 'cuadriceps', loft: 'pierna', thick: 0.012, belly: 0.66, res: [10, 16],
    rows: [[0.86, 100, 142], [0.74, 103, 160], [0.62, 100, 166], [0.52, 94, 150]] },
  { id: 'biceps femoral', muscle: 'isquios', loft: 'pierna', thick: 0.011, belly: 0.45, res: [10, 20],
    rows: [[0.89, -96, -30], [0.8, -97, -22], [0.7, -97, -24], [0.6, -95, -28], [0.515, -68, -34]] },
  { id: 'semitendinoso', muscle: 'isquios', loft: 'pierna', thick: 0.011, belly: 0.45, res: [10, 20],
    rows: [[0.89, -154, -84], [0.8, -170, -83], [0.7, -172, -83], [0.6, -162, -85], [0.515, -146, -112]] },

  // Pantorrilla: las dos cabezas del gemelo y, debajo, el sóleo hacia el tendón.
  { id: 'gemelo externo', muscle: 'gemelos', loft: 'pierna', thick: 0.01, belly: 0.4, res: [10, 16],
    rows: [[0.49, -95, -30], [0.42, -96, 0], [0.34, -96, -4], [0.268, -94, -50]] },
  { id: 'gemelo interno', muscle: 'gemelos', loft: 'pierna', thick: 0.011, belly: 0.42, res: [10, 16],
    rows: [[0.49, -150, -85], [0.42, -182, -84], [0.33, -180, -84], [0.25, -134, -86]] },
  { id: 'soleo', muscle: 'gemelos', loft: 'pierna', thick: 0.005, edge: 0.7, res: [8, 10],
    rows: [[0.3, -150, -30], [0.23, -130, -50], [0.15, -106, -74]] },

  // Relieves de la base (no seleccionables): dan lectura anatómica a zonas que no están en la lista de músculos.
  // El esternocleidomastoideo (delante y lados) y la subida del trapecio a la nuca (detrás) SÍ: son el «cuello».
  { id: 'aductores', muscle: 'aductores', loft: 'pierna', thick: 0.008, edge: 0.8, res: [8, 12],
    rows: [[0.875, 144, 208], [0.78, 156, 202], [0.68, 162, 200], [0.6, 166, 194]] },
  { id: 'tibial anterior', muscle: 'tibial', loft: 'pierna', thick: 0.008, edge: 0.7, res: [8, 12],
    rows: [[0.47, 26, 84], [0.38, 18, 86], [0.28, 38, 88], [0.17, 62, 90]] },
  { id: 'esternocleidomastoideo', muscle: 'cuello', loft: 'cuello', thick: 0.011, edge: 0.8, res: [6, 10],
    rows: [[1.492, 64, 84], [1.55, 30, 54], [1.612, -14, 16]] },
  { id: 'rotula', muscle: null, loft: 'pierna', thick: 0.006, edge: 0.8, res: [6, 6],
    rows: [[0.538, 72, 108], [0.5, 62, 118], [0.462, 76, 104]] },
];
