// Catálogo base de ejercicios que siembra `seed.ts` (solo datos, para poder comprobarlos en un test sin sembrar).
// Los MET son valores APROXIMADOS del Compendium of Physical Activities (Ainsworth et al., 2011): calistenia
// vigorosa 8,0 · moderada 3,8 · sentadillas 5,0 · pesas 8-15 repeticiones 3,5 · pesas vigoroso 6,0 · saco de boxeo 5,5 ·
// sparring 7,8 · correr 8 km/h 8,3 · caminar 4,8 km/h 3,5… Donde el Compendium no tiene el ejercicio exacto (press,
// remos, pádel) se ha puesto el de la actividad más parecida. Son ORIENTATIVOS: sirven para comparar y sumar el día,
// no para medir un gasto real. Los músculos son ids de la lista cerrada de `shared` (MUSCLES) y las partes, de MUSCLE_PARTS.
// EL ORDEN IMPORTA: en cada lista va primero el músculo (o la parte) que más trabaja; de ahí sale el reparto que se pinta.
// Estiramientos: «stretching, mild» del Compendium (2,3 MET); se apuntan en series × segundos y no suman carga.

export type SeedExercise = {
  name: string;
  kind: 'CARDIO' | 'STRENGTH';
  met: number;
  equipment: 'NONE' | 'DUMBBELLS' | 'GYM' | 'OTHER';
  primary: string[];
  secondary: string[];
  /** Segundos por repetición; solo se indica si no son los 3 por defecto (isométricos: 1). */
  secondsPerRep?: number;
  /** Partes concretas dentro de sus músculos; sin ellas trabaja el músculo entero. */
  parts: string[];
  stretch: boolean;
};

const s = (name: string, met: number, equipment: SeedExercise['equipment'], primary: string[], secondary: string[] = [], secondsPerRep?: number, parts: string[] = []): SeedExercise =>
  ({ name, kind: 'STRENGTH', met, equipment, primary, secondary, ...(secondsPerRep ? { secondsPerRep } : {}), parts, stretch: false });
const c = (name: string, met: number, equipment: SeedExercise['equipment'], primary: string[], secondary: string[] = []): SeedExercise =>
  ({ name, kind: 'CARDIO', met, equipment, primary, secondary, parts: [], stretch: false });
/** Estiramiento: series × segundos a 2,3 MET, sin material. */
const st = (name: string, primary: string[], parts: string[] = []): SeedExercise =>
  ({ name, kind: 'STRENGTH', met: 2.3, equipment: 'NONE', primary, secondary: [], secondsPerRep: 1, parts, stretch: true });

export const EXERCISES: SeedExercise[] = [
  // ── Peso corporal ──
  s('Flexiones', 8.0, 'NONE', ['pecho', 'triceps'], ['hombros', 'abdominales'], undefined, ['pecho.medio', 'hombros.anterior']),
  s('Sentadillas', 5.0, 'NONE', ['cuadriceps', 'gluteos'], ['isquios', 'lumbares'], undefined, ['gluteos.mayor']),
  s('Zancadas', 5.0, 'NONE', ['cuadriceps', 'gluteos'], ['isquios', 'gemelos'], undefined, ['gluteos.mayor']),
  s('Plancha', 3.8, 'NONE', ['abdominales'], ['hombros', 'lumbares'], 1),
  s('Plancha lateral', 3.8, 'NONE', ['abdominales'], ['gluteos', 'hombros'], 1, ['gluteos.medio']),
  s('Dominadas', 8.0, 'NONE', ['dorsales', 'biceps'], ['antebrazos', 'trapecio']),
  s('Fondos', 8.0, 'NONE', ['triceps', 'pecho'], ['hombros'], undefined, ['pecho.inferior', 'hombros.anterior']),
  s('Burpees', 8.0, 'NONE', ['cuadriceps', 'gluteos'], ['pecho', 'hombros', 'abdominales', 'triceps']),
  s('Abdominales', 3.8, 'NONE', ['abdominales']),
  s('Elevaciones de piernas', 3.8, 'NONE', ['abdominales']),
  s('Puente de glúteo', 3.5, 'NONE', ['gluteos'], ['isquios', 'lumbares'], undefined, ['gluteos.mayor']),
  s('Elevaciones de gemelos', 3.5, 'NONE', ['gemelos']),
  s('Superman', 3.5, 'NONE', ['lumbares'], ['gluteos'], undefined, ['gluteos.mayor']),
  s('Sentadilla sumo', 5.0, 'NONE', ['cuadriceps', 'gluteos'], ['isquios', 'lumbares'], undefined, ['gluteos.mayor']),
  s('Sentadilla búlgara', 5.0, 'NONE', ['cuadriceps', 'gluteos'], ['isquios', 'gemelos'], undefined, ['gluteos.mayor']),
  s('Sentadilla con salto', 8.0, 'NONE', ['cuadriceps', 'gluteos'], ['gemelos', 'isquios'], undefined, ['gluteos.mayor']),
  // ── Mancuernas ──
  s('Press de hombros con mancuernas', 5.0, 'DUMBBELLS', ['hombros'], ['triceps', 'trapecio'], undefined, ['hombros.anterior', 'hombros.lateral']),
  s('Remo con mancuerna', 5.0, 'DUMBBELLS', ['dorsales'], ['trapecio', 'biceps', 'hombros', 'antebrazos'], undefined, ['hombros.posterior']),
  s('Curl de bíceps con mancuernas', 3.5, 'DUMBBELLS', ['biceps'], ['antebrazos']),
  s('Peso muerto con mancuernas', 6.0, 'DUMBBELLS', ['isquios', 'gluteos', 'lumbares'], ['trapecio', 'antebrazos'], undefined, ['gluteos.mayor']),
  s('Press de pecho con mancuernas', 5.0, 'DUMBBELLS', ['pecho'], ['triceps', 'hombros'], undefined, ['pecho.medio', 'hombros.anterior']),
  s('Sentadilla goblet', 6.0, 'DUMBBELLS', ['cuadriceps', 'gluteos'], ['abdominales', 'isquios'], undefined, ['gluteos.mayor']),
  s('Elevaciones laterales', 3.5, 'DUMBBELLS', ['hombros'], ['trapecio'], undefined, ['hombros.lateral']),
  s('Extensión de tríceps con mancuerna', 3.5, 'DUMBBELLS', ['triceps']),
  // Sentadilla y, al subir, press por encima de la cabeza en un solo gesto. Sin entrada propia en el Compendium: pesas vigoroso.
  s('Sentadilla con press (thruster)', 6.0, 'DUMBBELLS', ['cuadriceps', 'gluteos', 'hombros'], ['triceps', 'abdominales', 'isquios'], undefined, ['gluteos.mayor', 'hombros.anterior', 'hombros.lateral']),
  // ── Gimnasio ──
  s('Press de banca', 6.0, 'GYM', ['pecho'], ['triceps', 'hombros'], undefined, ['pecho.medio', 'hombros.anterior']),
  s('Prensa de piernas', 6.0, 'GYM', ['cuadriceps', 'gluteos'], ['isquios'], undefined, ['gluteos.mayor']),
  s('Jalón al pecho', 5.0, 'GYM', ['dorsales'], ['biceps', 'antebrazos']),
  s('Remo en polea', 5.0, 'GYM', ['dorsales', 'trapecio'], ['biceps', 'hombros', 'antebrazos'], undefined, ['hombros.posterior']),
  s('Curl femoral', 3.5, 'GYM', ['isquios'], ['gemelos']),
  s('Extensión de cuádriceps', 3.5, 'GYM', ['cuadriceps']),
  s('Sentadilla con barra', 6.0, 'GYM', ['cuadriceps', 'gluteos'], ['lumbares', 'isquios', 'abdominales'], undefined, ['gluteos.mayor']),
  s('Peso muerto con barra', 6.0, 'GYM', ['gluteos', 'lumbares', 'isquios'], ['cuadriceps', 'trapecio', 'antebrazos', 'dorsales'], undefined, ['gluteos.mayor']),
  s('Press militar con barra', 6.0, 'GYM', ['hombros'], ['triceps', 'trapecio'], undefined, ['hombros.anterior', 'hombros.lateral']),
  // ── Por partes: pecho superior e inferior, deltoides anterior y posterior, glúteo medio, cuello ──
  s('Press inclinado con mancuernas', 5.0, 'DUMBBELLS', ['pecho'], ['hombros', 'triceps'], undefined, ['pecho.superior', 'hombros.anterior']),
  s('Flexiones con pies elevados', 8.0, 'NONE', ['pecho', 'triceps'], ['hombros', 'abdominales'], undefined, ['pecho.superior', 'hombros.anterior']),
  s('Aperturas con mancuernas', 3.5, 'DUMBBELLS', ['pecho'], ['hombros'], undefined, ['pecho.medio', 'hombros.anterior']),
  s('Cruce de poleas', 3.5, 'GYM', ['pecho'], ['hombros'], undefined, ['pecho.medio', 'hombros.anterior']),
  s('Flexiones con manos elevadas', 3.8, 'NONE', ['pecho', 'triceps'], ['hombros'], undefined, ['pecho.inferior', 'hombros.anterior']),
  s('Elevaciones frontales', 3.5, 'DUMBBELLS', ['hombros'], [], undefined, ['hombros.anterior']),
  s('Press Arnold', 5.0, 'DUMBBELLS', ['hombros'], ['triceps', 'trapecio'], undefined, ['hombros.anterior', 'hombros.lateral']),
  s('Pájaros con mancuernas', 3.5, 'DUMBBELLS', ['hombros'], ['trapecio', 'dorsales'], undefined, ['hombros.posterior']),
  s('Face pull (tirón a la cara)', 3.5, 'GYM', ['hombros'], ['trapecio'], undefined, ['hombros.posterior']),
  s('Hip thrust', 6.0, 'GYM', ['gluteos'], ['isquios', 'cuadriceps'], undefined, ['gluteos.mayor']),
  s('Patada de glúteo', 3.5, 'NONE', ['gluteos'], ['isquios', 'lumbares'], undefined, ['gluteos.mayor']),
  s('Abducción de cadera tumbado', 3.5, 'NONE', ['gluteos'], [], undefined, ['gluteos.medio']),
  s('Almeja con banda', 3.5, 'OTHER', ['gluteos'], [], undefined, ['gluteos.medio']),
  s('Pasos laterales con banda', 3.8, 'OTHER', ['gluteos'], ['cuadriceps'], undefined, ['gluteos.medio']),
  s('Cuello: barbilla hacia atrás (sacar papada)', 2.5, 'NONE', ['cuello'], [], undefined, ['cuello.delante']),
  s('Cuello: empujar la frente contra la mano', 2.5, 'NONE', ['cuello'], [], 1, ['cuello.delante']),
  s('Cuello: empujar la sien contra la mano', 2.5, 'NONE', ['cuello'], [], 1, ['cuello.lados']),
  s('Cuello: empujar la nuca contra las manos', 2.5, 'NONE', ['cuello'], ['trapecio'], 1, ['cuello.detras']),
  s('Press inclinado con barra', 6.0, 'GYM', ['pecho'], ['hombros', 'triceps'], undefined, ['pecho.superior', 'hombros.anterior']),
  s('Press declinado con mancuernas', 5.0, 'DUMBBELLS', ['pecho'], ['triceps', 'hombros'], undefined, ['pecho.inferior', 'hombros.anterior']),
  s('Cruce de poleas de arriba abajo', 3.5, 'GYM', ['pecho'], ['hombros'], undefined, ['pecho.inferior', 'hombros.anterior']),
  s('Flexiones en pica', 8.0, 'NONE', ['hombros', 'triceps'], ['pecho', 'abdominales'], undefined, ['hombros.anterior', 'hombros.lateral', 'pecho.superior']),
  s('Elevaciones laterales en polea', 3.5, 'GYM', ['hombros'], ['trapecio'], undefined, ['hombros.lateral']),
  s('Elevaciones laterales con banda', 3.5, 'OTHER', ['hombros'], ['trapecio'], undefined, ['hombros.lateral']),
  s('Pájaros tumbado boca abajo', 3.5, 'NONE', ['hombros'], ['trapecio', 'dorsales'], undefined, ['hombros.posterior']),
  s('Máquina de abductores', 3.5, 'GYM', ['gluteos'], [], undefined, ['gluteos.medio']),
  s('Puente de glúteo a una pierna', 3.8, 'NONE', ['gluteos'], ['isquios', 'lumbares'], undefined, ['gluteos.mayor', 'gluteos.medio']),
  // ── Estiramientos (para después de entrenar; no suman carga) ──
  st('Estiramiento de pecho en la puerta', ['pecho']),
  st('Estiramiento de pecho y hombro con manos atrás', ['pecho', 'hombros'], ['hombros.anterior']),
  st('Estiramiento de hombro cruzado', ['hombros'], ['hombros.posterior']),
  st('Estiramiento de glúteo: tobillo sobre la rodilla', ['gluteos']),
  st('Estiramiento de glúteo: postura de la paloma', ['gluteos']),
  st('Estiramiento de cuello: oreja al hombro', ['cuello', 'trapecio'], ['cuello.lados']),
  st('Estiramiento de cuello: barbilla al pecho', ['cuello'], ['cuello.detras']),
  st('Estiramiento de cuello: giro a cada lado', ['cuello'], ['cuello.lados']),
  // ── Cardio ──
  c('Boxeo con saco', 5.5, 'OTHER', ['hombros', 'abdominales'], ['triceps', 'pecho', 'dorsales']),
  c('Boxeo sparring', 7.8, 'OTHER', ['hombros', 'abdominales'], ['triceps', 'gemelos', 'dorsales']),
  c('Correr suave', 8.3, 'NONE', ['gemelos', 'cuadriceps'], ['isquios', 'gluteos']),
  c('Correr rápido', 11.0, 'NONE', ['gemelos', 'isquios', 'cuadriceps'], ['gluteos', 'abdominales']),
  c('Caminar', 3.5, 'NONE', ['gemelos'], ['cuadriceps', 'gluteos']),
  c('Caminar rápido', 5.0, 'NONE', ['gemelos'], ['cuadriceps', 'gluteos']),
  c('Senderismo', 6.0, 'NONE', ['cuadriceps', 'gluteos'], ['gemelos', 'isquios']),
  c('Bicicleta', 7.5, 'OTHER', ['cuadriceps'], ['gluteos', 'gemelos', 'isquios']),
  c('Bicicleta estática', 6.8, 'GYM', ['cuadriceps'], ['gluteos', 'gemelos', 'isquios']),
  c('Elíptica', 5.0, 'GYM', ['cuadriceps', 'gluteos'], ['isquios', 'gemelos']),
  c('Comba', 11.8, 'OTHER', ['gemelos'], ['cuadriceps', 'hombros', 'antebrazos']),
  c('Natación', 5.8, 'OTHER', ['dorsales', 'hombros'], ['triceps', 'pecho', 'abdominales']),
  c('Remo en máquina', 7.0, 'GYM', ['cuadriceps', 'dorsales'], ['gluteos', 'lumbares', 'biceps']),
  c('HIIT', 8.0, 'NONE', ['cuadriceps', 'gluteos'], ['abdominales', 'hombros', 'pecho']),
  c('Yoga', 2.5, 'NONE', [], ['abdominales', 'lumbares', 'hombros']),
  c('Pilates', 3.0, 'NONE', ['abdominales'], ['lumbares', 'gluteos']),
  c('Pádel', 6.0, 'OTHER', ['cuadriceps', 'gemelos'], ['hombros', 'antebrazos', 'gluteos']),
  c('Fútbol', 7.0, 'OTHER', ['cuadriceps', 'gemelos'], ['isquios', 'gluteos']),
];
