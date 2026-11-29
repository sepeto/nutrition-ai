// Ejercicio: la lista cerrada de músculos y las formas de datos (ejercicio, sesión, rutina, resúmenes y balance de
// energía) que viajan entre API, web y herramientas de los agentes. Los números los calcula `services/`.

/** Lista cerrada de grupos musculares (ids en ascii). El orden es el del mapa: de arriba abajo, frente y espalda. */
export const MUSCLES = [
  'pecho', 'hombros', 'biceps', 'triceps', 'antebrazos', 'abdominales', 'dorsales', 'trapecio', 'lumbares',
  'gluteos', 'cuadriceps', 'isquios', 'aductores', 'gemelos', 'tibial', 'cuello',
] as const;
export type MuscleId = (typeof MUSCLES)[number];

export const MUSCLE_LABEL: Record<MuscleId, string> = {
  pecho: 'Pecho', hombros: 'Hombros', biceps: 'Bíceps', triceps: 'Tríceps', antebrazos: 'Antebrazos', abdominales: 'Abdominales',
  dorsales: 'Dorsales', trapecio: 'Trapecio', lumbares: 'Lumbares', gluteos: 'Glúteos', cuadriceps: 'Cuádriceps',
  isquios: 'Isquios', aductores: 'Aductores', gemelos: 'Gemelos', tibial: 'Tibial', cuello: 'Cuello',
};

/**
 * Partes dentro de un músculo (solo los que las tienen). Un ejercicio dice qué partes trabaja en `parts`; el que no
 * dice ninguna trabaja el músculo entero y solo cuenta en su total. El glúteo son sus tres músculos: mayor, medio y menor.
 */
export const MUSCLE_PARTS = {
  pecho: ['pecho.superior', 'pecho.medio', 'pecho.inferior'],
  hombros: ['hombros.anterior', 'hombros.lateral', 'hombros.posterior'],
  gluteos: ['gluteos.mayor', 'gluteos.medio', 'gluteos.menor'],
  cuello: ['cuello.delante', 'cuello.lados', 'cuello.detras'],
  abdominales: ['abdominales.superior', 'abdominales.inferior', 'abdominales.oblicuos', 'abdominales.profundo'],
  trapecio: ['trapecio.superior', 'trapecio.medio', 'trapecio.inferior'],
  cuadriceps: ['cuadriceps.lateral', 'cuadriceps.recto', 'cuadriceps.interno'],
} as const satisfies Partial<Record<MuscleId, readonly string[]>>;
export type MusclePartId = (typeof MUSCLE_PARTS)[keyof typeof MUSCLE_PARTS][number];
export const MUSCLE_PART_IDS = Object.values(MUSCLE_PARTS).flat() as MusclePartId[];
/** Nombres llanos, de una palabra (caben en el dibujo): «delante» y no «anterior»; en glúteos, los de sus tres músculos. */
export const MUSCLE_PART_LABEL: Record<MusclePartId, string> = {
  'pecho.superior': 'Superior', 'pecho.medio': 'Medio', 'pecho.inferior': 'Inferior',
  'hombros.anterior': 'Delante', 'hombros.lateral': 'Lado', 'hombros.posterior': 'Detrás',
  'gluteos.mayor': 'Mayor', 'gluteos.medio': 'Medio', 'gluteos.menor': 'Menor',
  'cuello.delante': 'Delante', 'cuello.lados': 'Lados', 'cuello.detras': 'Detrás',
  'abdominales.superior': 'Superior', 'abdominales.inferior': 'Inferior', 'abdominales.oblicuos': 'Oblicuos', 'abdominales.profundo': 'Core',
  'trapecio.superior': 'Superior', 'trapecio.medio': 'Medio', 'trapecio.inferior': 'Inferior',
  'cuadriceps.lateral': 'Lateral', 'cuadriceps.recto': 'Central', 'cuadriceps.interno': 'Interna',
};
/** Partes de un músculo, o lista vacía si no se divide. */
export const partsOf = (muscle: MuscleId): readonly MusclePartId[] => (MUSCLE_PARTS as Partial<Record<MuscleId, readonly MusclePartId[]>>)[muscle] ?? [];
/** Músculo al que pertenece una parte («pecho.superior» → «pecho»). */
export const muscleOfPart = (part: MusclePartId): MuscleId => part.slice(0, part.indexOf('.')) as MuscleId;

/** CARDIO se mide en minutos; STRENGTH en series × repeticiones. */
export type ExerciseKind = 'CARDIO' | 'STRENGTH';
export const EXERCISE_EQUIPMENT = ['NONE', 'DUMBBELLS', 'GYM', 'OTHER'] as const;
export type ExerciseEquipment = (typeof EXERCISE_EQUIPMENT)[number];
export const EQUIPMENT_LABEL: Record<ExerciseEquipment, string> = { NONE: 'Peso corporal', DUMBBELLS: 'Mancuernas', GYM: 'Gimnasio', OTHER: 'Otro material' };

/**
 * Movimientos con animación propia (`MoveAnimation` en la web). La clave se deduce del nombre del ejercicio: no hay
 * columna en la base de datos. TODO ejercicio del catálogo tiene la suya (hay test): varios comparten movimiento cuando
 * el gesto es el mismo (los curl de muñeca, las elevaciones laterales…). Un ejercicio de fuera del catálogo (estimado
 * por un agente) no tiene clave y enseña solo sus músculos.
 */
export const MOVE_ANIMATIONS = [
  // Los primeros, con indicaciones de técnica propias (apps/web/lib/moveFrames.ts).
  'pushup', 'squat', 'plank', 'lunge', 'press', 'curl', 'boxing', 'goblet', 'backsquat', 'thruster', 'jumpsquat', 'bulgarian',
  'benchpress', 'dbbench', 'pullup', 'sideplank', 'superman', 'jumprope', 'highknees',
  // Fuerza (movesStrength.ts).
  'barcurl', 'frontraise', 'yraise', 'pushdown', 'overheadext', 'ohpress', 'shrug', 'barshrug', 'straightpull', 'facepull', 'airrow', 'pallof',
  'woodchop', 'crossover', 'crossoverup', 'crossoverdown', 'squeeze', 'wristroller', 'platehold', 'wallslide', 'chintuck', 'neckfront', 'neckside', 'neckback',
  'deadlift', 'bardeadlift', 'rdl', 'barrdl', 'goodmorning', 'singlerdl', 'bentrow', 'barrow', 'bentfly', 'kickback', 'calfraise', 'dbcalfraise',
  'singlecalf', 'seatedcalf', 'wallsit', 'stepup', 'lateralraise', 'pullapart', 'hipabduction', 'hipadduction', 'sidesteps', 'sidelunge', 'seatedabduction', 'seatedadduction',
  'kneesqueeze', 'latpulldown', 'wristcurl', 'barwristcurl', 'concentrationcurl', 'legextension', 'legcurl', 'legpress', 'nordic', 'inclinepress', 'barinclinepress', 'declinepress',
  'fly', 'inclinefly', 'pullover', 'skullcrusher', 'backextension', 'dips', 'benchdips', 'hanghold', 'hanglegraise', 'invertedrow', 'declinepushup', 'inclinepushup',
  'pikepushup', 'mountain', 'shouldertap', 'ballplank', 'copenhagen', 'abwheel', 'burpee', 'crunch', 'weightedcrunch', 'cablecrunch', 'legraise', 'reversecrunch',
  'hollow', 'deadbug', 'bicycle', 'russiantwist', 'vacuum', 'necklift', 'bridge', 'singlebridge', 'hipthrust', 'hamslide', 'pronelift', 'proneneck',
  'donkeykick', 'birddog', 'sideabduction', 'clam', 'reverseclam', 'innerraise', 'sideneck',
  // Cardio, calentamientos y estiramientos (movesMobility.ts).
  'walk', 'farmerwalk', 'run', 'elliptical', 'cycle', 'swim', 'rower', 'seatedrow', 'yoga', 'pilates', 'racket', 'kick',
  'armsopen', 'armcircle', 'elbowflex', 'wristcircle', 'twist', 'shrugfree', 'halfsquat', 'legswing', 'neckroll', 'cheststretch', 'cheststretchlow', 'cheststretchhigh',
  'handsback', 'bicepswall', 'crossarm', 'armbehind', 'tricepstretch', 'forearmstretch', 'hug', 'kneestochest', 'supinetwist', 'childpose', 'sphinx', 'cobra',
  'catcow', 'threadneedle', 'latframe', 'sidebend', 'neckdown', 'neckupstretch', 'eartoshoulder', 'figurefour', 'pigeon', 'seatedknee', 'supineham', 'standham',
  'quadstretch', 'hipflexor', 'butterfly', 'calfwall', 'calfbent',
] as const;
export type MoveAnimationId = (typeof MOVE_ANIMATIONS)[number];

const normalizeName = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Nombre del ejercicio en el catálogo → animación. Se compara sin tildes ni mayúsculas. */
const ANIMATION_BY_NAME: Record<string, MoveAnimationId> = Object.fromEntries(Object.entries({
  Flexiones: 'pushup', Sentadillas: 'squat', Plancha: 'plank', Zancadas: 'lunge',
  'Press de hombros con mancuernas': 'press', 'Curl de bíceps con mancuernas': 'curl',
  'Boxeo con saco': 'boxing', 'Boxeo sparring': 'boxing',
  // De perfil la sentadilla sumo se ve igual que la normal: comparte animación.
  'Sentadilla goblet': 'goblet', 'Sentadilla con barra': 'backsquat', 'Sentadilla sumo': 'squat', 'Sentadilla búlgara': 'bulgarian',
  'Sentadilla con salto': 'jumpsquat', 'Sentadilla con press (thruster)': 'thruster',
  'Press de banca': 'benchpress', 'Press de pecho con mancuernas': 'dbbench',
  Dominadas: 'pullup', 'Plancha lateral': 'sideplank', Superman: 'superman', Comba: 'jumprope', HIIT: 'highknees',
  'Bicho muerto (brazo y pierna contrarios boca arriba)': 'deadbug',
  'Plancha con toques de hombro': 'shouldertap',
  'Barca (hollow)': 'hollow',
  'Vacío abdominal': 'vacuum',
  'Escaladores': 'mountain',
  'Rueda abdominal': 'abwheel',
  'Press Pallof con banda': 'pallof',
  'Press Pallof en polea': 'pallof',
  'Plancha con los pies en un balón': 'ballplank',
  'Fondos': 'dips',
  'Burpees': 'burpee',
  'Abdominales': 'crunch',
  'Elevaciones de piernas': 'legraise',
  'Abdominales con peso en el pecho': 'weightedcrunch',
  'Crunch en polea': 'cablecrunch',
  'Crunch inverso': 'reversecrunch',
  'Elevación de piernas colgado': 'hanglegraise',
  'Giros rusos': 'russiantwist',
  'Abdominales en bicicleta': 'bicycle',
  'Leñador en polea': 'woodchop',
  'Encogimientos de hombros con mancuernas': 'shrug',
  'Encogimientos de hombros con barra': 'barshrug',
  'Encogimientos de hombros con una mochila cargada': 'shrugfree',
  'Elevación en T tumbado boca abajo': 'pronelift',
  'Remo con banda con los codos abiertos': 'facepull',
  'Elevación en Y tumbado boca abajo': 'pronelift',
  'Deslizamiento de brazos en la pared': 'wallslide',
  'Elevación en Y en polea': 'yraise',
  'Puente de glúteo': 'bridge',
  'Elevaciones de gemelos': 'calfraise',
  'Remo con mancuerna': 'bentrow',
  'Peso muerto con mancuernas': 'deadlift',
  'Elevaciones laterales': 'lateralraise',
  'Extensión de tríceps con mancuerna': 'overheadext',
  'Prensa de piernas': 'legpress',
  'Jalón al pecho': 'latpulldown',
  'Remo en polea': 'seatedrow',
  'Curl femoral': 'legcurl',
  'Extensión de cuádriceps': 'legextension',
  'Peso muerto con barra': 'bardeadlift',
  'Press militar con barra': 'ohpress',
  'Press inclinado con mancuernas': 'inclinepress',
  'Flexiones con pies elevados': 'declinepushup',
  'Aperturas con mancuernas': 'fly',
  'Aperturas inclinadas con mancuernas': 'inclinefly',
  'Cruce de poleas de abajo arriba': 'crossoverup',
  'Cruce de poleas': 'crossover',
  'Flexiones con manos elevadas': 'inclinepushup',
  'Elevaciones frontales': 'frontraise',
  'Press Arnold': 'press',
  'Pájaros con mancuernas': 'bentfly',
  'Face pull (tirón a la cara)': 'facepull',
  'Elevaciones laterales con botellas de agua': 'lateralraise',
  'Pájaros en máquina': 'pullapart',
  'Separar la banda con los brazos estirados': 'pullapart',
  'Hip thrust': 'hipthrust',
  'Patada de glúteo': 'donkeykick',
  'Abducción de cadera tumbado': 'sideabduction',
  'Abducción tumbado con la punta del pie hacia dentro': 'sideabduction',
  'Rotación interna de cadera con banda': 'reverseclam',
  'Almeja con banda': 'clam',
  'Pasos laterales con banda': 'sidesteps',
  'Cuello: barbilla hacia atrás (sacar papada)': 'chintuck',
  'Cuello: empujar la frente contra la mano': 'neckfront',
  'Cuello: empujar la sien contra la mano': 'neckside',
  'Cuello: empujar la nuca contra las manos': 'neckback',
  'Press inclinado con barra': 'barinclinepress',
  'Press declinado con mancuernas': 'declinepress',
  'Cruce de poleas de arriba abajo': 'crossoverdown',
  'Flexiones en pica': 'pikepushup',
  'Elevaciones laterales en polea': 'lateralraise',
  'Elevaciones laterales con banda': 'lateralraise',
  'Pájaros tumbado boca abajo': 'pronelift',
  'Máquina de abductores': 'seatedabduction',
  'Abducción de cadera de pie en polea': 'hipabduction',
  'Almeja invertida': 'reverseclam',
  'Puente de glúteo a una pierna': 'singlebridge',
  'Curl de muñeca con mancuernas': 'wristcurl',
  'Curl de muñeca inverso con mancuernas': 'wristcurl',
  'Curl de muñeca con barra': 'barwristcurl',
  'Curl inverso con barra': 'barcurl',
  'Colgarse de una barra': 'hanghold',
  'Apretar una pelota o una toalla': 'squeeze',
  'Curl de muñeca con una botella de agua': 'wristcurl',
  'Curl de muñeca inverso con una botella de agua': 'wristcurl',
  'Girar la muñeca con un martillo': 'wristcircle',
  'Flexiones sobre las yemas de los dedos': 'pushup',
  'Enrollar una cuerda con peso': 'wristroller',
  'Abrir los dedos contra una goma': 'squeeze',
  'Colgarse de una toalla': 'hanghold',
  'Curl de muñeca en polea': 'wristcurl',
  'Sujetar discos con los dedos (pinza)': 'platehold',
  'Paseo del granjero': 'farmerwalk',
  'Curl martillo con mancuernas': 'curl',
  'Curl concentrado con mancuerna': 'concentrationcurl',
  'Curl de bíceps con barra': 'barcurl',
  'Curl de bíceps en polea': 'elbowflex',
  'Curl de bíceps con banda': 'elbowflex',
  'Curl de bíceps con una mochila cargada': 'elbowflex',
  'Dominadas con las palmas hacia ti': 'pullup',
  'Extensión de tríceps en polea': 'pushdown',
  'Press francés con barra': 'skullcrusher',
  'Patada de tríceps con mancuerna': 'kickback',
  'Fondos en banco': 'benchdips',
  'Flexiones diamante': 'pushup',
  'Remo invertido bajo una mesa': 'invertedrow',
  'Remo con una mochila cargada': 'bentrow',
  'Remo con barra': 'barrow',
  'Jalón con los brazos rectos en polea': 'straightpull',
  'Pullover con mancuerna': 'pullover',
  'Remo con banda': 'seatedrow',
  'Buenos días sin peso': 'goodmorning',
  'Brazo y pierna contrarios a cuatro apoyos': 'birddog',
  'Extensión lumbar en banco': 'backextension',
  'Peso muerto rumano con mancuernas': 'rdl',
  'Peso muerto rumano con barra': 'barrdl',
  'Peso muerto a una pierna': 'singlerdl',
  'Curl femoral deslizando los talones': 'hamslide',
  'Curl nórdico': 'nordic',
  'Curl femoral con banda': 'legcurl',
  'Sentadilla isométrica en la pared': 'wallsit',
  'Subir a un banco': 'stepup',
  'Elevaciones de gemelos a una pierna': 'singlecalf',
  'Elevaciones de gemelos con mancuernas': 'dbcalfraise',
  'Elevaciones de gemelos en máquina': 'calfraise',
  'Elevaciones de gemelos sentado': 'seatedcalf',
  'Plancha Copenhague': 'copenhagen',
  'Apretar un balón entre las rodillas': 'kneesqueeze',
  'Elevación de la pierna de abajo tumbado de lado': 'innerraise',
  'Zancada lateral': 'sidelunge',
  'Máquina de aductores': 'seatedadduction',
  'Sentadilla hack': 'backsquat', 'Sentadilla sissy': 'squat', 'Extensión de rodilla sentado': 'legextension',
  'Elevación de pierna recta tumbado': 'legraise', 'Extensión de cuádriceps con banda': 'legextension',
  'Sentadilla con los talones elevados': 'squat', 'Bajada lenta de escalón': 'stepup', 'Extensión final de rodilla con banda': 'halfsquat',
  'Elevación de puntas apoyado en la pared': 'calfraise', 'Caminar de talones': 'walk', 'Elevación de puntas con banda': 'seatedcalf',
  'Elevación de puntas con mancuerna': 'seatedcalf', 'Estiramiento de cuádriceps tumbado de lado': 'quadstretch',
  'Estiramiento de tibial: sentado sobre los talones': 'childpose', 'Estiramiento de tibial de pie': 'calfwall',
  'Calentamiento de tobillos: círculos y puntas arriba': 'calfraise',
  'Aducción de cadera en polea': 'hipadduction',
  'Aducción de cadera con banda': 'hipadduction',
  'Cuello: levantar la cabeza tumbado boca arriba': 'necklift',
  'Cuello: empujar la frente contra una banda': 'neckfront',
  'Cuello: levantar la cabeza tumbado de lado': 'sideneck',
  'Cuello: empujar la sien contra una banda': 'neckside',
  'Cuello: levantar la cabeza tumbado boca abajo': 'proneneck',
  'Cuello: empujar la nuca contra una banda': 'neckback',
  'Estiramiento de pecho en la puerta': 'cheststretch',
  'Estiramiento de pecho en la puerta: codo bajo': 'cheststretchlow',
  'Estiramiento de pecho en la puerta: codo alto': 'cheststretchhigh',
  'Estiramiento de pecho y hombro con manos atrás': 'handsback',
  'Estiramiento de hombro cruzado': 'crossarm',
  'Estiramiento de hombro: brazo por detrás de la espalda': 'armbehind',
  'Estiramiento de bíceps en la pared': 'bicepswall',
  'Estiramiento de tríceps tras la cabeza': 'tricepstretch',
  'Estiramiento de antebrazos: dedos hacia ti': 'forearmstretch',
  'Estiramiento lumbar: rodillas al pecho': 'kneestochest',
  'Estiramiento lumbar: postura del niño': 'childpose',
  'Estiramiento lumbar: giro tumbado': 'supinetwist',
  'Estiramiento de antebrazos: dorso de la mano hacia ti': 'forearmstretch',
  'Estiramiento de antebrazos: palmas en la mesa': 'forearmstretch',
  'Estiramiento de bíceps: manos atrás sentado': 'handsback',
  'Estiramiento de tríceps con toalla': 'tricepstretch',
  'Estiramiento de gemelos: rodilla doblada': 'calfbent',
  'Estiramiento del core: esfinge con respiración': 'sphinx',
  'Estiramiento lumbar: gato y vaca': 'catcow',
  'Estiramiento de dorsales agarrado a un marco': 'latframe',
  'Estiramiento de dorsales: inclinación lateral': 'sidebend',
  'Estiramiento de trapecio: mirada a la axila': 'neckdown',
  'Estiramiento de trapecio medio: abrazo redondeando la espalda': 'hug',
  'Estiramiento de trapecio inferior: enhebrar la aguja': 'threadneedle',
  'Estiramiento de oblicuos: inclinación lateral con el brazo arriba': 'sidebend',
  'Estiramiento de abdominales: cobra': 'cobra',
  'Estiramiento de glúteo: tobillo sobre la rodilla': 'figurefour',
  'Estiramiento de glúteo: postura de la paloma': 'pigeon',
  'Estiramiento de glúteo sentado: rodilla al pecho': 'seatedknee',
  'Estiramiento de cadera lateral: pierna cruzada por detrás': 'sidebend',
  'Estiramiento de isquios tumbado': 'supineham',
  'Estiramiento de isquios de pie': 'standham',
  'Estiramiento de cuádriceps de pie': 'quadstretch',
  'Estiramiento de cadera en zancada': 'hipflexor',
  'Estiramiento de aductores: mariposa': 'butterfly',
  'Estiramiento de aductores: zancada lateral baja': 'sidelunge',
  'Estiramiento de gemelos en la pared': 'calfwall',
  'Estiramiento de cuello: oreja al hombro': 'eartoshoulder',
  'Estiramiento de cuello: barbilla al pecho': 'neckdown',
  'Estiramiento de cuello: barbilla al techo': 'neckupstretch',
  'Estiramiento de cuello: giro a cada lado': 'neckroll',
  'Calentamiento de pecho: abrazos y aperturas': 'armsopen',
  'Calentamiento de hombros: círculos de brazos': 'armcircle',
  'Calentamiento de brazos: flexión y extensión de codos': 'elbowflex',
  'Calentamiento de muñecas: círculos': 'wristcircle',
  'Calentamiento de tronco: giros de pie': 'twist',
  'Calentamiento de espalda: remo al aire': 'airrow',
  'Calentamiento de trapecio: hombros arriba y atrás': 'shrugfree',
  'Calentamiento lumbar: bisagra de cadera sin peso': 'goodmorning',
  'Calentamiento de glúteos: puente suave': 'bridge',
  'Calentamiento de cadera: pierna al lado de pie': 'hipabduction',
  'Calentamiento de piernas: sentadilla a medio recorrido': 'halfsquat',
  'Calentamiento de isquios: balanceo de pierna': 'legswing',
  'Calentamiento de aductores: balanceo lateral de pierna': 'hipabduction',
  'Calentamiento de gemelos: talones arriba': 'calfraise',
  'Calentamiento de cuello: medio círculo': 'neckroll',
  'Correr suave': 'run',
  'Correr rápido': 'run',
  'Caminar': 'walk',
  'Caminar rápido': 'walk',
  'Senderismo': 'walk',
  'Bicicleta': 'cycle',
  'Bicicleta estática': 'cycle',
  'Elíptica': 'elliptical',
  'Natación': 'swim',
  'Remo en máquina': 'rower',
  'Yoga': 'yoga',
  'Pilates': 'pilates',
  'Pádel': 'racket',
  'Fútbol': 'kick',
} satisfies Record<string, MoveAnimationId>).map(([name, id]) => [normalizeName(name), id]));

/** Animación de un ejercicio por su nombre, o null si no tiene. */
export function animationFor(name: string): MoveAnimationId | null {
  return ANIMATION_BY_NAME[normalizeName(name)] ?? null;
}

/** Cuánto se ha trabajado un músculo en un periodo. Lo calcula `services/exercise.ts` (`muscleLoads`). */
export interface MuscleLoadDTO {
  muscle: MuscleId;
  label: string;
  /** Series: 1 por serie al músculo principal y 0,5 al de apoyo. */
  sets: number;
  /** Minutos de cardio que lo implican: enteros si es principal y la mitad si es de apoyo. */
  cardioMinutes: number;
  /** Intensidad para pintar el mapa: 0 = nada, 1 = poco, 2 = medio, 3 = mucho. */
  level: MuscleLevel;
}

/** Nivel de intensidad de un músculo: 0 sin trabajar · 1 poco · 2 medio · 3 muy trabajado. Lo calcula el backend. */
export type MuscleLevel = 0 | 1 | 2 | 3;
/** Nivel por músculo: el contrato que pinta el cuerpo (2D o 3D), igual para Hoy, Semana y la vista previa. */
export type MuscleLevels = Partial<Record<MuscleId, MuscleLevel>>;

/** Cómo se reparte un músculo entre sus partes en un ejercicio: tanto por ciento de cada una (suman 100). */
export interface PartShareDTO { part: MusclePartId; label: string; share: number }
/**
 * Cuánto trabaja un músculo en UN ejercicio, comparado con el que más trabaja en él (`share`, 0-100; el principal
 * es 100) y su nivel para pintarlo (3 mucho · 2 bastante · 1 algo). No es carga acumulada: es el reparto del esfuerzo.
 */
export interface ExerciseFocusDTO { muscle: MuscleId; label: string; share: number; level: 1 | 2 | 3; parts: PartShareDTO[] }

export interface ExerciseDTO {
  id: string;
  name: string;
  kind: ExerciseKind;
  /** Intensidad (1 MET = reposo). Orientativa. */
  met: number;
  /** Segundos por repetición (3 por defecto; en isométricos las «reps» son segundos → 1). */
  secondsPerRep: number;
  primaryMuscles: MuscleId[];
  secondaryMuscles: MuscleId[];
  equipment: ExerciseEquipment;
  videoUrl: string | null;
  /** Partes concretas que trabaja dentro de sus músculos (`MUSCLE_PARTS`); vacío = el músculo entero. */
  parts: MusclePartId[];
  /** Es un estiramiento: se apunta en series × segundos, suma sus pocas kcal y NO suma carga (series, color ni «última vez»). */
  stretch: boolean;
  /** Es un calentamiento (movilidad suave antes de entrenar). Siempre va con `stretch`: tampoco suma carga. */
  warmup: boolean;
  /** «Cómo se hace», en pasos cortos (hoy, los estiramientos y calentamientos del catálogo). Vacío si no hay. */
  howTo: string[];
  /** Qué músculos trabaja y cuánto cada uno, del que más al que menos, con el reparto entre sus partes. Lo calcula `services`. */
  focus: ExerciseFocusDTO[];
  /** Clave de la animación propia del movimiento («Cómo se hace»), o null si no tiene. */
  animation: MoveAnimationId | null;
  /** ESTIMATED = lo propuso un agente (nombre, tipo, MET y músculos), sin contrastar. */
  source: 'CATALOG' | 'ESTIMATED';
}

/** Cantidad de un ejercicio: `minutes`, o bien `sets` × `reps`. `weightKg` es la carga (no entra en las kcal). */
export interface ExerciseAmount {
  minutes: number | null;
  sets: number | null;
  reps: number | null;
  weightKg: number | null;
}

export interface WorkoutEntryDTO extends ExerciseAmount {
  id: string;
  exercise: ExerciseDTO;
  /** kcal NETAS (por encima del reposo), calculadas al guardar. */
  kcal: number;
}

/** Una sesión de ejercicio hecha. ROUTINE = rutina del día confirmada con un toque, sin LLM. */
export interface WorkoutDTO {
  id: string;
  source: 'TEXT' | 'ROUTINE' | 'MANUAL';
  performedAt: string;
  localDate: string;
  note: string | null;
  /** Suma de las kcal netas de sus entradas. */
  kcal: number;
  /** Peso corporal usado en el cálculo; `weightAssumed` = no había peso anotado y se usaron 70 kg. */
  bodyWeightKg: number;
  weightAssumed: boolean;
  entries: WorkoutEntryDTO[];
}

/** El ejercicio de un día: kcal netas, músculos trabajados (los de apoyo no repiten los principales) y sesiones. */
export interface DayExerciseDTO {
  date: string;
  kcal: number;
  /** Alguna sesión del día se calculó con el peso supuesto (70 kg). */
  weightAssumed: boolean;
  primaryMuscles: MuscleId[];
  secondaryMuscles: MuscleId[];
  /** Todos los músculos, en el orden de MUSCLES, con sus series, minutos de cardio y nivel del día. */
  muscles: MuscleLoadDTO[];
  /** Lo mismo que `muscles[].level`, por id de músculo: lo que pinta el cuerpo. */
  levels: MuscleLevels;
  workouts: WorkoutDTO[];
}

export interface RoutineItemDTO extends ExerciseAmount {
  id: string;
  /** 1 = lunes … 7 = domingo. */
  weekday: number;
  exercise: ExerciseDTO;
}

export interface RoutineDTO {
  id: string;
  name: string;
  updatedAt: string;
  /** Último día (domingo) en que vale; null = sin fecha de fin. Pasado ese día, `expired` y ya no propone nada. */
  endsOn: string | null;
  expired: boolean;
  /** Ordenados por día de la semana y, dentro del día, por su orden. */
  items: RoutineItemDTO[];
}

/** Lo que toca hoy según la rutina y qué parte está ya hecha. Sin rutina: `routineName` null e `items` vacío. */
export interface RoutineTodayDTO {
  date: string;
  /** 1 = lunes … 7 = domingo. */
  weekday: number;
  routineName: string | null;
  /** Vigencia de la rutina (ver `RoutineDTO`). Caducada: `items` vacío y `expired` true. */
  endsOn: string | null;
  expired: boolean;
  /** `done`: ese ejercicio ya está en alguna sesión del día. `estimatedKcal`: lo que sumaría con el peso actual. */
  items: (RoutineItemDTO & { done: boolean; estimatedKcal: number })[];
  /** Sesión creada al confirmar la rutina de hoy, si ya se confirmó. */
  workoutId: string | null;
}

/** Respuesta de `GET /api/exercise/day`: el día de ejercicio más lo que toca según la rutina. */
export interface ExerciseDayDTO extends DayExerciseDTO {
  routine: RoutineTodayDTO;
  /** Peso corporal con el que se calcularía HOY una sesión nueva; `assumed` = no hay ninguno anotado (70 kg). */
  bodyWeight: { kg: number; assumed: boolean };
}

/** Respuesta de `POST /api/exercise/preview`: lo que saldría de unas entradas, SIN guardar nada. */
export interface ExercisePreviewDTO {
  /** En el mismo orden que la petición. */
  entries: (ExerciseAmount & { exercise: ExerciseDTO; kcal: number })[];
  kcal: number;
  bodyWeightKg: number;
  weightAssumed: boolean;
  primaryMuscles: MuscleId[];
  secondaryMuscles: MuscleId[];
  muscles: MuscleLoadDTO[];
  levels: MuscleLevels;
  /** Cuánto trabaja cada músculo en lo que se está apuntando (el reparto del esfuerzo, no la carga acumulada). */
  focus: MuscleLevels;
}

/** Un ejercicio que la persona ya ha hecho (últimos 90 días): cuántas veces y la última cantidad, para proponerla. */
export interface RecentExerciseDTO {
  exercise: ExerciseDTO;
  times: number;
  lastDate: string;
  last: ExerciseAmount;
}

/** Por qué se sugiere un ejercicio para un músculo: ya lo hace esa persona, o solo porque lo trabaja de principal. */
export type MuscleSuggestionReason = 'usual' | 'primary';

export interface MuscleSuggestionDTO {
  exercise: ExerciseDTO;
  reason: MuscleSuggestionReason;
  /** Última cantidad que hizo esa persona (90 días), para añadirlo de un toque; null si no lo ha hecho. */
  last: ExerciseAmount | null;
}

/**
 * Respuesta de `GET /api/exercise/muscle/:muscle`: lo que se enseña al tocar un músculo. El orden de `suggestions` lo
 * decide `services/exercise.ts` (`rankForMuscle`): lo que sueles hacer, el material que usas, con animación.
 */
/** Carga de una parte de un músculo en los últimos 7 días (mismas reglas que el músculo: 1 por serie de principal, 0,5 de apoyo). */
export interface MusclePartLoadDTO {
  part: MusclePartId;
  label: string;
  sets: number;
  level: MuscleLevel;
}

export interface MuscleFocusDTO {
  muscle: MuscleId;
  label: string;
  /** Sus partes con las series de los últimos 7 días; vacío si el músculo no se divide. */
  parts: MusclePartLoadDTO[];
  /** Estiramientos de ese músculo, en el mismo orden que las sugerencias (lo que sueles hacer primero). */
  stretches: MuscleSuggestionDTO[];
  /** Calentamientos de ese músculo, igual ordenados. */
  warmups: MuscleSuggestionDTO[];
  /** Último día en que se trabajó (de principal o de apoyo) y cuántos días hace; null si nunca. */
  lastDate: string | null;
  daysSince: number | null;
  /** TODOS los ejercicios del catálogo que lo trabajan como principal (sin estiramientos), del más al menos interesante. */
  suggestions: MuscleSuggestionDTO[];
  /** Para cada parte, los ids de `suggestions` que la trabajan, del que más la trabaja al que menos (lo que ya haces, delante). */
  partOrder: Partial<Record<MusclePartId, string[]>>;
}

/**
 * Reparto de un periodo por grupo muscular. Por defecto los últimos 7 días; el periodo se elige con `LoadPeriod`
 * (7 días, semana natural, 30 días o mes natural) y los niveles y la zona de referencia se escalan a su duración.
 */
export interface WeeklyExerciseDTO {
  from: string;
  to: string;
  /** Periodo pedido y días que abarca (de `from` a `to`, incluidos). */
  period: '7d' | 'week' | '30d' | 'month';
  days: number;
  sessions: number;
  /** kcal netas de la semana. */
  kcal: number;
  /** Minutos de los ejercicios de tipo CARDIO (aparte de las series). */
  cardioMinutes: number;
  /** Todos los músculos, en el orden de MUSCLES. Series: 1 por serie al músculo principal y 0,5 al de apoyo. */
  muscles: MuscleLoadDTO[];
  /** Nivel de la semana por id de músculo (lo mismo que `muscles[].level`): lo que pinta el cuerpo. */
  levels: MuscleLevels;
  /** El músculo con menos series de la semana; null si no hubo ninguna serie (no hay con qué comparar). */
  leastWorked: MuscleId | null;
  /** Zona orientativa de series por músculo PARA ESTE PERIODO (10-20 a la semana, escalada), para pintar la franja. */
  setsReference: { min: number; max: number };
  /** Series por músculo en el periodo anterior equivalente (para ver si subes o bajas). */
  previousSets: Partial<Record<MuscleId, number>>;
  previousFrom: string;
  previousTo: string;
}

/**
 * Balance de energía del día, en kcal. Gasto total = basal + movimiento diario + ejercicio; balance = comido − gasto
 * (negativo = déficit). Si la ficha está incompleta, lo que no se puede calcular va a `null` y `missing` dice qué falta.
 */
export interface EnergyDTO {
  eatenKcal: number;
  /** Metabolismo basal (Mifflin-St Jeor). */
  bmrKcal: number | null;
  /** Movimiento del día a día sin deporte: basal × (factor de actividad − 1). */
  dailyMovementKcal: number | null;
  /** kcal netas del ejercicio registrado ese día. */
  exerciseKcal: number;
  totalExpenditureKcal: number | null;
  balanceKcal: number | null;
  missing: string[];
}
