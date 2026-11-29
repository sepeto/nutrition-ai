// Qué parte trabaja cada ejercicio en los músculos que su línea del catálogo no detalla (casi siempre los de apoyo):
// el trapecio de un press es el superior, el abdomen de una sentadilla es el core, el hombro de una plancha es el de
// delante. `exercises.ts` las añade DETRÁS de las que ya declara cada ejercicio, así que no cambian cuál es la principal.
// Lo que no aparece aquí trabaja el músculo entero (colgarse, comba, el hombro al nadar) y usa el reparto por defecto.
const CORE = 'abdominales.profundo';
const FRONT = 'hombros.anterior';
const UP = 'trapecio.superior';
const MID = 'trapecio.medio';
const GLUTE = 'gluteos.mayor';

const OTHER: Record<string, string[]> = {
  // Abdomen de apoyo = sujetar el tronco (core)
  Flexiones: [CORE], 'Flexiones con pies elevados': [CORE], 'Flexiones en pica': [CORE], 'Flexiones diamante': [CORE, FRONT],
  'Sentadilla goblet': [CORE], 'Sentadilla con press (thruster)': [CORE], 'Sentadilla con barra': [CORE],
  'Paseo del granjero': [CORE, GLUTE], 'Brazo y pierna contrarios a cuatro apoyos': [CORE, FRONT],
  // Hombro y pecho de apoyo
  Plancha: [FRONT], 'Plancha con toques de hombro': [FRONT], Escaladores: [FRONT], 'Rueda abdominal': [FRONT],
  'Press Pallof con banda': [FRONT], 'Press Pallof en polea': [FRONT], 'Plancha con los pies en un balón': [FRONT],
  'Plancha lateral': ['hombros.lateral'], 'Leñador en polea': [FRONT],
  'Elevación en Y tumbado boca abajo': ['hombros.posterior'], 'Elevación en Y en polea': ['hombros.posterior'],
  'Deslizamiento de brazos en la pared': [FRONT], 'Flexiones sobre las yemas de los dedos': [FRONT],
  'Enrollar una cuerda con peso': [FRONT], 'Patada de tríceps con mancuerna': ['hombros.posterior'],
  'Fondos en banco': ['pecho.inferior', FRONT], 'Pullover con mancuerna': ['pecho.inferior'],
  // Trapecio de apoyo: arriba al empujar o cargar peso colgando, en medio al remar, abajo al colgarse y tirar
  Dominadas: ['trapecio.inferior'], 'Dominadas con las palmas hacia ti': ['trapecio.inferior'],
  'Press de hombros con mancuernas': [UP], 'Press militar con barra': [UP], 'Press Arnold': [UP],
  'Elevaciones laterales': [UP], 'Elevaciones laterales con botellas de agua': [UP], 'Elevaciones laterales en polea': [UP],
  'Elevaciones laterales con banda': [UP],
  'Peso muerto con mancuernas': [UP], 'Peso muerto con barra': [UP], 'Peso muerto rumano con barra': [UP],
  'Remo con mancuerna': [MID], 'Remo con una mochila cargada': [MID], 'Remo con banda': [MID],
  'Pájaros con mancuernas': [MID], 'Pájaros en máquina': [MID], 'Pájaros tumbado boca abajo': [MID],
  'Separar la banda con los brazos estirados': [MID],
  'Cuello: empujar la nuca contra las manos': [UP], 'Cuello: levantar la cabeza tumbado boca abajo': [UP],
  'Cuello: empujar la nuca contra una banda': [UP],
  // Glúteo de apoyo
  Burpees: [GLUTE, 'pecho.medio', FRONT, CORE], 'Curl nórdico': [GLUTE], 'Sentadilla isométrica en la pared': [GLUTE],
  'Estiramiento lumbar: giro tumbado': [GLUTE],
  // Cardio
  'Boxeo con saco': [FRONT, 'abdominales.oblicuos', 'pecho.medio'], 'Boxeo sparring': [FRONT, 'abdominales.oblicuos'],
  'Correr suave': [GLUTE], 'Correr rápido': [GLUTE, CORE], Caminar: [GLUTE], 'Caminar rápido': [GLUTE], Senderismo: [GLUTE],
  Bicicleta: [GLUTE], 'Bicicleta estática': [GLUTE], 'Elíptica': [GLUTE], 'Remo en máquina': [GLUTE],
  HIIT: [GLUTE, CORE, FRONT, 'pecho.medio'], Pilates: [CORE, GLUTE], Yoga: [CORE],
  'Pádel': ['gluteos.medio', FRONT], 'Fútbol': [GLUTE], 'Natación': [CORE, FRONT],
};

// Cuádriceps. En sentadillas, zancadas, prensa y pedaleo trabajan los vastos (el de fuera, el que más) y el recto
// femoral apenas (Zabaleta-Korta y cols., 2021); el recto trabaja al estirar la rodilla sin doblar la cadera, al
// subir la pierna y al esprintar o golpear un balón.
const VASTI = ['cuadriceps.lateral', 'cuadriceps.interno'];
const QUAD = ['cuadriceps.lateral', 'cuadriceps.recto', 'cuadriceps.interno'];
const RECTUS = ['cuadriceps.recto'];
const QUADS: Record<string, string[]> = {
  Sentadillas: VASTI, Zancadas: VASTI, Burpees: VASTI, 'Sentadilla sumo': VASTI, 'Sentadilla búlgara': VASTI,
  'Sentadilla con salto': VASTI, 'Sentadilla goblet': VASTI, 'Sentadilla con press (thruster)': VASTI,
  'Prensa de piernas': VASTI, 'Sentadilla con barra': VASTI, 'Sentadilla isométrica en la pared': VASTI,
  'Subir a un banco': VASTI, 'Zancada lateral': VASTI, 'Peso muerto con barra': VASTI, 'Hip thrust': VASTI,
  'Pasos laterales con banda': VASTI,
  'Extensión de cuádriceps': ['cuadriceps.recto', 'cuadriceps.lateral', 'cuadriceps.interno'],
  'Barca (hollow)': RECTUS, Escaladores: RECTUS,
  'Correr suave': QUAD, 'Correr rápido': QUAD, HIIT: QUAD, 'Fútbol': QUAD,
  Caminar: VASTI, 'Caminar rápido': VASTI, Senderismo: VASTI, Bicicleta: VASTI, 'Bicicleta estática': VASTI,
  'Elíptica': VASTI, Comba: VASTI, 'Remo en máquina': VASTI, 'Pádel': VASTI,
};

export const SUPPORT_PARTS: Record<string, string[]> = Object.fromEntries(
  [...new Set([...Object.keys(OTHER), ...Object.keys(QUADS)])].map((name) => [name, [...(OTHER[name] ?? []), ...(QUADS[name] ?? [])]]),
);
