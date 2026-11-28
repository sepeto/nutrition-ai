// Dibujo ampliado de los músculos que se dividen en partes (pecho, hombros, glúteos y cuello): un esquema por músculo,
// en un lienzo de 220 × 112, con un trazado por parte (o dos, si la parte está a los dos lados). Dibujo propio y
// esquemático: sirve para elegir la parte con el dedo, no es una lámina de anatomía. Sin React, para poder probarlo.
import type { MuscleId, MusclePartId } from '@nutrition/shared';

export const PART_VIEW = { width: 220, height: 112 };

/** Contexto que no se toca (cabeza, línea de hombros) y rótulos de vista («Frente», «Nuca»). */
export interface PartExtra { d?: string; text?: string; at?: [number, number] }

export interface PartShape {
  part: MusclePartId;
  d: string;
  /** Dónde va el nombre de la parte; sin él, ese trazado no lleva texto (es el lado espejado). */
  label?: [number, number];
}

/** Qué es cada parte y con qué gesto trabaja más: el texto del detalle que se abre al elegirla. */
export const PART_INFO: Record<MusclePartId, string> = {
  'pecho.superior': 'La zona de arriba, pegada a la clavícula. Trabaja más cuando empujas hacia arriba y adelante: press inclinado o flexiones con los pies en alto.',
  'pecho.medio': 'El grueso del pectoral. Es lo que más trabaja al empujar de frente: flexiones, press de banca y aperturas.',
  'pecho.inferior': 'El borde de abajo. Trabaja más cuando empujas hacia abajo: fondos, press declinado o flexiones con las manos en alto.',
  'hombros.anterior': 'La cara de delante del hombro. Ya trabaja en casi todo lo que sea empujar (press, flexiones), así que rara vez le falta.',
  'hombros.lateral': 'El lado del hombro: el que da anchura. Solo trabaja de verdad al separar el brazo del cuerpo: elevaciones laterales.',
  'hombros.posterior': 'La cara de atrás. Suele ser la más olvidada; trabaja al llevar los brazos hacia atrás: pájaros, tirón a la cara y remos.',
  'gluteos.mayor': 'La nalga: el músculo grande que estira la cadera. Trabaja en sentadillas, peso muerto, puentes y empuje de cadera.',
  'gluteos.medio': 'Arriba y al lado de la cadera. Sujeta la pelvis al andar y al apoyarte en una pierna; trabaja al separar la pierna: abducciones, almeja, pasos laterales.',
  'cuello.delante': 'Los músculos que meten la barbilla y sujetan la cabeza por delante. Los más castigados con el móvil y la pantalla.',
  'cuello.lados': 'Los que inclinan y giran la cabeza. Se cargan al dormir mal o llevar peso en un hombro.',
  'cuello.detras': 'La nuca: sujeta la cabeza erguida. Suele doler tras muchas horas mirando hacia abajo.',
};

export const PART_SHAPES: Partial<Record<MuscleId, { note: string; shapes: PartShape[]; extras?: PartExtra[] }>> = {
  pecho: {
    note: 'Visto de frente',
    shapes: [
      { part: 'pecho.superior', d: 'M112,14 L196,22 Q205,34 201,42 L112,38 Z', label: [156, 32] },
      { part: 'pecho.medio', d: 'M112,41 L201,45 Q202,64 191,72 L112,68 Z', label: [156, 60] },
      { part: 'pecho.inferior', d: 'M112,71 L189,75 Q168,98 112,96 Z', label: [146, 88] },
      { part: 'pecho.superior', d: 'M108,14 L24,22 Q15,34 19,42 L108,38 Z', label: [64, 32] },
      { part: 'pecho.medio', d: 'M108,41 L19,45 Q18,64 29,72 L108,68 Z', label: [64, 60] },
      { part: 'pecho.inferior', d: 'M108,71 L31,75 Q52,98 108,96 Z', label: [74, 88] },
    ],
  },
  hombros: {
    note: 'Hombro visto de lado: delante es la parte del pecho; detrás, la de la espalda',
    shapes: [
      { part: 'hombros.anterior', d: 'M62,16 Q40,24 40,52 Q50,80 92,100 L84,18 Z', label: [64, 52] },
      { part: 'hombros.lateral', d: 'M88,16 L132,16 L122,100 L98,100 Z', label: [110, 56] },
      { part: 'hombros.posterior', d: 'M158,16 Q180,24 180,52 Q170,80 128,100 L136,18 Z', label: [156, 52] },
    ],
  },
  gluteos: {
    note: 'Visto de espaldas: el centro es la nalga; el lateral, arriba y al lado',
    shapes: [
      { part: 'gluteos.medio', d: 'M30,46 Q40,10 100,16 L104,44 Q60,32 30,46 Z', label: [66, 31] },
      { part: 'gluteos.mayor', d: 'M28,50 Q62,34 104,48 L106,94 Q60,112 30,88 Z', label: [68, 76] },
      { part: 'gluteos.medio', d: 'M190,46 Q180,10 120,16 L116,44 Q160,32 190,46 Z', label: [154, 31] },
      { part: 'gluteos.mayor', d: 'M192,50 Q158,34 116,48 L114,94 Q160,112 190,88 Z', label: [152, 76] },
    ],
  },
  cuello: {
    note: 'El cuello de frente y por detrás',
    shapes: [
      { part: 'cuello.lados', d: 'M40,40 L54,40 L52,88 L22,88 Z', label: [38, 68] },
      { part: 'cuello.delante', d: 'M56,40 L88,40 L90,88 L54,88 Z', label: [72, 68] },
      { part: 'cuello.lados', d: 'M90,40 L104,40 L122,88 L92,88 Z', label: [106, 68] },
      { part: 'cuello.detras', d: 'M150,40 L186,40 L196,88 L140,88 Z', label: [168, 68] },
    ],
    extras: [
      { d: 'M72,4 Q92,4 92,22 Q92,38 72,38 Q52,38 52,22 Q52,4 72,4 Z' },
      { d: 'M168,4 Q188,4 188,22 Q188,38 168,38 Q148,38 148,22 Q148,4 168,4 Z' },
      { text: 'De frente', at: [72, 104] }, { text: 'Por detrás (nuca)', at: [168, 104] },
    ],
  },
};
