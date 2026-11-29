// Dibujo ampliado de los músculos que se dividen en partes (pecho, hombros, glúteos, cuello, abdominales, trapecio y cuádriceps): un esquema por músculo,
// en un lienzo de 220 × 112, con un trazado por parte (o dos, si la parte está a los dos lados). Dibujo propio y
// esquemático, pero cada parte sigue el recorrido de sus fibras: el pecho se junta hacia la axila, el hombro baja hacia
// el brazo y los glúteos medio y menor bajan en abanico al lateral de la cadera. Sin React, para poder probarlo.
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
  'pecho.superior': 'Las fibras que bajan de la clavícula hacia la axila. Trabaja más cuando empujas hacia arriba y adelante: press inclinado o flexiones con los pies en alto.',
  'pecho.medio': 'El grueso del pectoral. Es lo que más trabaja al empujar de frente: flexiones, press de banca y aperturas.',
  'pecho.inferior': 'Las fibras que suben de las costillas hacia la axila. Trabaja más cuando empujas hacia abajo: fondos, press declinado o flexiones con las manos en alto.',
  'hombros.anterior': 'La cara de delante del hombro. Ya trabaja en casi todo lo que sea empujar (press, flexiones), así que rara vez le falta.',
  'hombros.lateral': 'El lado del hombro: el que da anchura. Solo trabaja de verdad al separar el brazo del cuerpo: elevaciones laterales.',
  'hombros.posterior': 'La cara de atrás. Suele ser la más olvidada; trabaja al llevar los brazos hacia atrás: pájaros, tirón a la cara y remos.',
  'gluteos.mayor': 'La nalga. Sus fibras cruzan en diagonal, del sacro al lateral del muslo: estira la cadera. Trabaja en sentadillas, peso muerto, puentes y empuje de cadera.',
  'gluteos.medio': 'Un abanico que baja de la cresta de la cadera al saliente del fémur. Sujeta la pelvis al apoyarte en una pierna y separa la pierna: abducciones, almeja, pasos laterales.',
  'gluteos.menor': 'El más pequeño y profundo, debajo del medio y algo más adelante. Ayuda a separar la pierna y la gira hacia dentro: abducciones con la punta del pie hacia dentro.',
  'abdominales.superior': 'El recto del abdomen, del esternón al ombligo. El recto se contrae casi entero en cualquier abdominal (así lo miden los estudios); esta mitad trabaja algo más al enrollar el tronco: abdominales y crunch en polea.',
  'abdominales.inferior': 'El recto del abdomen, del ombligo al pubis. No se aísla, pero trabaja algo más cuando es la pelvis la que sube hacia las costillas: crunch inverso y elevaciones de piernas.',
  'abdominales.oblicuos': 'Los costados. Sus fibras van en diagonal, de las costillas a la cadera: giran e inclinan el tronco y lo sujetan de lado. Giros rusos, leñador y plancha lateral.',
  'abdominales.profundo': 'La faja profunda (el transverso) que, con oblicuos y lumbares, rodea la cintura. No se ve ni mueve el tronco: lo sujeta. Trabaja cuando aguantas quieto: planchas, bicho muerto, Pallof y rueda.',
  'trapecio.superior': 'Del cuello a la clavícula y la punta del hombro. Sube y sujeta el hombro: encogimientos y cargar peso con los brazos colgando. Es la parte que más se carga con el estrés.',
  'trapecio.medio': 'Fibras horizontales, de la columna al hombro. Junta los omóplatos: remos con los codos abiertos, tirón a la cara y elevaciones en T.',
  'cuadriceps.lateral': 'El vasto externo: la cara de fuera del muslo y la parte más grande. Es la que más trabaja en cualquier sentadilla, zancada o prensa; no hay ejercicio que la aísle.',
  'cuadriceps.recto': 'El recto femoral, en el centro del muslo. Es el único que cruza la cadera y apenas crece con sentadillas: trabaja al estirar la rodilla sin doblar la cadera, como en la extensión de cuádriceps o la sentadilla sissy.',
  'cuadriceps.interno': 'El vasto interno: la «lágrima» de dentro del muslo, justo encima de la rodilla. Trabaja con los otros vastos; se le pide algo más al doblar mucho la rodilla y en el último tramo al estirarla.',
  'trapecio.inferior': 'Las fibras que suben desde media espalda hasta el omóplato. Lo baja y lo gira al levantar el brazo; suele ser la más débil. Elevaciones en Y y deslizamientos en la pared.',
  'cuello.delante': 'Los músculos que meten la barbilla y sujetan la cabeza por delante. Los más castigados con el móvil y la pantalla.',
  'cuello.lados': 'Los que inclinan y giran la cabeza. Se cargan al dormir mal o llevar peso en un hombro.',
  'cuello.detras': 'La nuca: sujeta la cabeza erguida. Suele doler tras muchas horas mirando hacia abajo.',
};

export const PART_SHAPES: Partial<Record<MuscleId, { note: string; shapes: PartShape[]; extras?: PartExtra[] }>> = {
  pecho: {
    note: 'Visto de frente',
    shapes: [
      { part: 'pecho.superior', d: 'M112,14 L186,18 Q202,26 207,46 L112,40 Z', label: [152, 31] },
      { part: 'pecho.medio', d: 'M112,43 L207,49 Q208,53 205,56 L112,70 Z', label: [148, 58] },
      { part: 'pecho.inferior', d: 'M112,73 L204,59 Q190,92 150,98 Q125,100 112,94 Z', label: [148, 85] },
      { part: 'pecho.superior', d: 'M108,14 L34,18 Q18,26 13,46 L108,40 Z', label: [68, 31] },
      { part: 'pecho.medio', d: 'M108,43 L13,49 Q12,53 15,56 L108,70 Z', label: [72, 58] },
      { part: 'pecho.inferior', d: 'M108,73 L16,59 Q30,92 70,98 Q95,100 108,94 Z', label: [72, 85] },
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
    note: 'Visto de espaldas',
    shapes: [
      { part: 'gluteos.mayor', d: 'M116,34 Q150,36 188,60 Q192,84 160,98 Q130,104 114,92 Z', label: [146, 76] },
      { part: 'gluteos.medio', d: 'M118,18 Q138,10 154,13 L185,54 Q150,30 117,31 Z', label: [143, 24] },
      { part: 'gluteos.menor', d: 'M158,14 Q198,22 192,57 L188,55 Z', label: [181, 34] },
      { part: 'gluteos.mayor', d: 'M104,34 Q70,36 32,60 Q28,84 60,98 Q90,104 106,92 Z', label: [74, 76] },
      { part: 'gluteos.medio', d: 'M102,18 Q82,10 66,13 L35,54 Q70,30 103,31 Z', label: [77, 24] },
      { part: 'gluteos.menor', d: 'M62,14 Q22,22 28,57 L32,55 Z', label: [39, 34] },
    ],
  },
  cuadriceps: {
    note: 'Muslos vistos de frente. Debajo del central hay un cuarto músculo, el vasto intermedio, que no se ve',
    shapes: [
      { part: 'cuadriceps.lateral', d: 'M176,8 Q204,14 206,42 Q204,80 186,102 L170,100 Q180,58 170,10 Z', label: [190, 50] },
      { part: 'cuadriceps.recto', d: 'M138,8 L166,9 Q176,58 166,98 L152,98 Q140,60 138,8 Z', label: [156, 34] },
      { part: 'cuadriceps.interno', d: 'M114,40 Q130,42 138,60 Q144,82 148,98 L134,104 Q118,94 114,70 Z', label: [130, 78] },
      { part: 'cuadriceps.lateral', d: 'M44,8 Q16,14 14,42 Q16,80 34,102 L50,100 Q40,58 50,10 Z', label: [30, 50] },
      { part: 'cuadriceps.recto', d: 'M82,8 L54,9 Q44,58 54,98 L68,98 Q80,60 82,8 Z', label: [64, 34] },
      { part: 'cuadriceps.interno', d: 'M106,40 Q90,42 82,60 Q76,82 72,98 L86,104 Q102,94 106,70 Z', label: [90, 78] },
    ],
  },
  abdominales: {
    note: 'Visto de frente. El core es la faja profunda que rodea la cintura: aquí, lo que asoma a los lados',
    shapes: [
      { part: 'abdominales.profundo', d: 'M10,40 Q24,36 36,38 Q34,62 46,86 Q28,90 12,84 Z', label: [24, 64] },
      { part: 'abdominales.profundo', d: 'M210,40 Q196,36 184,38 Q186,62 174,86 Q192,90 208,84 Z' },
      { part: 'abdominales.superior', d: 'M86,10 Q110,5 134,10 L136,57 L84,57 Z', label: [110, 36] },
      { part: 'abdominales.inferior', d: 'M84,60 L136,60 Q134,88 118,104 L102,104 Q86,88 84,60 Z', label: [110, 80] },
      { part: 'abdominales.oblicuos', d: 'M140,12 Q170,14 180,30 Q182,62 170,86 Q158,92 140,66 Z', label: [160, 50] },
      { part: 'abdominales.oblicuos', d: 'M80,12 Q50,14 40,30 Q38,62 50,86 Q62,92 80,66 Z', label: [60, 50] },
    ],
  },
  trapecio: {
    note: 'Visto de espaldas',
    shapes: [
      { part: 'trapecio.superior', d: 'M112,4 Q124,24 200,30 L198,46 L112,44 Z', label: [150, 38] },
      { part: 'trapecio.medio', d: 'M112,47 L198,49 Q190,62 168,64 L112,62 Z', label: [146, 57] },
      { part: 'trapecio.inferior', d: 'M112,65 L166,67 Q140,84 112,108 Z', label: [130, 77] },
      { part: 'trapecio.superior', d: 'M108,4 Q96,24 20,30 L22,46 L108,44 Z', label: [70, 38] },
      { part: 'trapecio.medio', d: 'M108,47 L22,49 Q30,62 52,64 L108,62 Z', label: [74, 57] },
      { part: 'trapecio.inferior', d: 'M108,65 L54,67 Q80,84 108,108 Z', label: [90, 77] },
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
