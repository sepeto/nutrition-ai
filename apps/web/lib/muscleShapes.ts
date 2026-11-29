// Trazados del mapa muscular (dibujo propio): silueta y grupos musculares de una figura de frente y otra de espaldas.
// Lienzo de 200 × 420 por figura, unas 8 cabezas de alto. Solo se dibuja la MITAD izquierda (x ≤ 100): la derecha es
// su reflejo (`MIRROR`), así la figura es simétrica por construcción. Sin React, para poder comprobarlo en un test.
import type { MuscleId } from '@nutrition/shared';

export const MAP_WIDTH = 200;
export const MAP_HEIGHT = 420;
/** Transformación SVG que refleja la mitad izquierda sobre el eje x = 100. */
export const MIRROR = `translate(${MAP_WIDTH},0) scale(-1,1)`;

/** Cabeza (elipse centrada, no se refleja). */
export const HEAD = { cx: 100, cy: 35, rx: 16.5, ry: 21.5 };

/** Media silueta: cuello, tronco y pierna en un trazado; brazo y mano en otro. Valen para frente y espalda. */
export const HALF_BODY: string[] = [
  // cuello → trapecio → hombro → axila → cintura → cadera → muslo → rodilla → gemelo → tobillo → pie → cara interna → ingle
  'M100,54 L90.5,54 L90.5,65 Q85,74 72,78 L59,80 Q50,83 47,97 L66,111 Q68,138 73,162 Q67,182 66,206 Q58,250 69,296 '
  + 'Q67,303 68,311 Q58,336 69,366 Q74,380 75,388 Q70,396 68,401 Q66,408 75,408 L89,408 Q94,406 92,399 Q89,394 88,388 '
  + 'Q97,356 94,326 Q91,312 92,297 Q98,256 100,216 Z',
  // hombro → brazo → codo → antebrazo → muñeca → mano → cara interna → axila
  'M60,80 Q49,82 46,97 Q42,124 41,151 Q32,170 34,192 L35,212 Q30,225 32,239 Q38,250 45,242 Q49,229 46.5,212 '
  + 'Q54,188 57,160 Q64,140 67,111 Z',
];

export interface MusclePart {
  muscle: MuscleId;
  /** Trazado de la mitad izquierda; se pinta también reflejado. */
  d: string;
}

const part = (muscle: MuscleId, d: string): MusclePart => ({ muscle, d });
const DELTOID = 'M62,82 Q50,84 48,98 Q46,108 48,117 Q56,110 63,102 Q69,93 70,83 Q66,81 62,82 Z';
const UPPER_ARM = 'M48,121 Q43,135 44,149 Q50,157 56,149 Q62,132 64,114 Q57,108 48,121 Z';
const FOREARM = 'M39,162 Q34,178 37,197 Q40,204 44,204 Q52,186 55,164 Q47,155 39,162 Z';

export const FRONT: MusclePart[] = [
  part('cuello', 'M99,55 L89,56 L88,66 Q93,72 99,74 Z'),
  part('hombros', DELTOID),
  part('pecho', 'M98,85 Q84,81 73,85 Q66,93 67,106 Q73,118 86,119 Q94,118 98,114 Z'),
  part('biceps', UPPER_ARM),
  part('antebrazos', FOREARM),
  // Recto abdominal: tres segmentos y el tramo bajo; el oblicuo va integrado en «abdominales».
  part('abdominales', 'M86,122 Q91,120 98,121 L98,133 L86,134 Q85,128 86,122 Z'),
  part('abdominales', 'M86,137 L98,136 L98,148 L86,149 Z'),
  part('abdominales', 'M86,152 L98,151 L98,163 L86,164 Z'),
  part('abdominales', 'M86,167 L98,166 L98,198 Q89,194 86,180 Z'),
  part('abdominales', 'M69,120 Q76,124 82,126 L82,180 Q79,192 73,200 Q70,182 75,162 Q71,140 69,120 Z'),
  part('cuadriceps', 'M69,215 Q60,252 71,293 Q80,301 90,293 Q96,254 97,223 Q84,207 69,215 Z'),
  // Aductores: la cara interna del muslo, pintada encima del cuádriceps.
  part('aductores', 'M98,221 L98,264 Q94,274 91,263 Q88,240 90,222 Q94,215 98,221 Z'),
  part('gemelos', 'M70,316 Q62,338 71,366 Q77,373 81,362 Q84,338 82,316 Q76,309 70,316 Z'),
  part('gemelos', 'M86,318 Q94,334 92,358 Q88,364 86,352 Z'),
  // Tibial anterior: la espinilla, por la cara de fuera de la tibia.
  part('tibial', 'M76,316 Q82,318 84,330 Q85,348 82,362 Q78,360 76,344 Q74,330 76,316 Z'),
];

export const BACK: MusclePart[] = [
  part('trapecio', 'M100,56 L92,59 Q86,72 63,81 Q78,89 90,96 L98,142 L100,142 Z'),
  // La nuca se pinta encima del arranque del trapecio.
  part('cuello', 'M99,55 L90,58 L90,68 Q95,70.5 99,69 Z'),
  part('hombros', DELTOID),
  part('dorsales', 'M68,112 Q79,105 88,101 L96,146 L98,170 Q84,166 76,158 Q71,136 68,112 Z'),
  part('triceps', UPPER_ARM),
  part('antebrazos', FOREARM),
  part('lumbares', 'M88,172 L98,174 L98,201 Q90,199 84,193 Q84,181 88,172 Z'),
  part('gluteos', 'M69,206 Q71,195 84,197 L98,204 L98,234 Q84,244 71,234 Q65,220 69,206 Z'),
  part('isquios', 'M69,242 Q61,270 71,295 Q80,301 90,295 Q95,270 97,240 Q84,250 69,242 Z'),
  part('gemelos', 'M68,313 Q60,336 68,360 Q74,368 80,358 L80,315 Q75,308 68,313 Z'),
  part('gemelos', 'M83,315 L83,358 Q88,366 93,351 Q96,333 93,315 Q88,310 83,315 Z'),
];
