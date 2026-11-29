// Catálogo base de ejercicios que siembra `seed.ts` (solo datos, para poder comprobarlos en un test sin sembrar).
// Los MET son valores APROXIMADOS del Compendium of Physical Activities (Ainsworth et al., 2011): calistenia
// vigorosa 8,0 · moderada 3,8 · sentadillas 5,0 · pesas 8-15 repeticiones 3,5 · pesas vigoroso 6,0 · saco de boxeo 5,5 ·
// sparring 7,8 · correr 8 km/h 8,3 · caminar 4,8 km/h 3,5… Donde el Compendium no tiene el ejercicio exacto (press,
// remos, pádel) se ha puesto el de la actividad más parecida. Son ORIENTATIVOS: sirven para comparar y sumar el día,
// no para medir un gasto real. Los músculos son ids de la lista cerrada de `shared` (MUSCLES) y las partes, de MUSCLE_PARTS.
// EL ORDEN IMPORTA: en cada lista va primero el músculo (o la parte) que más trabaja; de ahí sale el reparto que se pinta.
// Estiramientos: «stretching, mild» del Compendium (2,3 MET); se apuntan en series × segundos y no suman carga.
// Calentamientos (`wu`): movilidad suave para antes de entrenar; se guardan como estiramientos (no suman carga) con
// `warmup`. Hay al menos un calentamiento por músculo y un estiramiento por músculo y por cada una de sus partes.
// Hay al menos uno por músculo y cada uno lleva su «cómo se hace» (`howTo`): postura, qué mover y dónde se nota o qué evitar.
import { HOW_TO } from './exerciseHowTo';
import { SUPPORT_PARTS } from './exerciseSupportParts';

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
  /** «Cómo se hace», en dos o tres pasos cortos. */
  howTo?: string[];
  /** Calentamiento: va con `stretch` (no suma carga). */
  warmup?: boolean;
};

const s = (name: string, met: number, equipment: SeedExercise['equipment'], primary: string[], secondary: string[] = [], secondsPerRep?: number, parts: string[] = []): SeedExercise =>
  ({ name, kind: 'STRENGTH', met, equipment, primary, secondary, ...(secondsPerRep ? { secondsPerRep } : {}), parts, stretch: false });
const c = (name: string, met: number, equipment: SeedExercise['equipment'], primary: string[], secondary: string[] = []): SeedExercise =>
  ({ name, kind: 'CARDIO', met, equipment, primary, secondary, parts: [], stretch: false });
/** Estiramiento: series × segundos a 2,3 MET, sin material. */
const st = (name: string, primary: string[], parts: string[], howTo: string[]): SeedExercise =>
  ({ name, kind: 'STRENGTH', met: 2.3, equipment: 'NONE', primary, secondary: [], secondsPerRep: 1, parts, stretch: true, howTo });
/** Calentamiento: movilidad suave, series × segundos, sin material; no suma carga. */
const wu = (name: string, primary: string[], parts: string[], howTo: string[]): SeedExercise => ({ ...st(name, primary, parts, howTo), warmup: true });

const BASE: SeedExercise[] = [
  // ── Peso corporal ──
  s('Flexiones', 8.0, 'NONE', ['pecho', 'triceps'], ['hombros', 'abdominales'], undefined, ['pecho.medio', 'hombros.anterior']),
  s('Sentadillas', 5.0, 'NONE', ['cuadriceps', 'gluteos'], ['isquios', 'lumbares'], undefined, ['gluteos.mayor']),
  s('Zancadas', 5.0, 'NONE', ['cuadriceps', 'gluteos'], ['isquios', 'gemelos'], undefined, ['gluteos.mayor']),
  s('Plancha', 3.8, 'NONE', ['abdominales'], ['hombros', 'lumbares'], 1, ['abdominales.profundo']),
  // Core: la faja profunda (transverso) con oblicuos y lumbares. No mueve el tronco: lo sujeta mientras se mueven brazos o piernas.
  s('Bicho muerto (brazo y pierna contrarios boca arriba)', 3.5, 'NONE', ['abdominales'], ['lumbares'], undefined, ['abdominales.profundo']),
  s('Plancha con toques de hombro', 3.8, 'NONE', ['abdominales'], ['hombros', 'lumbares'], undefined, ['abdominales.profundo', 'abdominales.oblicuos']),
  s('Barca (hollow)', 3.8, 'NONE', ['abdominales'], ['cuadriceps'], 1, ['abdominales.profundo', 'abdominales.inferior']),
  s('Vacío abdominal', 2.5, 'NONE', ['abdominales'], [], 1, ['abdominales.profundo']),
  s('Escaladores', 8.0, 'NONE', ['abdominales'], ['hombros', 'cuadriceps'], undefined, ['abdominales.profundo', 'abdominales.inferior']),
  s('Rueda abdominal', 3.8, 'OTHER', ['abdominales'], ['dorsales', 'hombros', 'lumbares'], undefined, ['abdominales.profundo', 'abdominales.superior']),
  s('Press Pallof con banda', 3.5, 'OTHER', ['abdominales'], ['hombros'], undefined, ['abdominales.profundo', 'abdominales.oblicuos']),
  s('Press Pallof en polea', 3.5, 'GYM', ['abdominales'], ['hombros'], undefined, ['abdominales.profundo', 'abdominales.oblicuos']),
  s('Plancha con los pies en un balón', 3.8, 'OTHER', ['abdominales'], ['hombros', 'lumbares'], 1, ['abdominales.profundo']),
  s('Plancha lateral', 3.8, 'NONE', ['abdominales'], ['gluteos', 'hombros'], 1, ['abdominales.oblicuos', 'gluteos.medio']),
  s('Dominadas', 8.0, 'NONE', ['dorsales', 'biceps'], ['antebrazos', 'trapecio']),
  s('Fondos', 8.0, 'NONE', ['triceps', 'pecho'], ['hombros'], undefined, ['pecho.inferior', 'hombros.anterior']),
  s('Burpees', 8.0, 'NONE', ['cuadriceps', 'gluteos'], ['pecho', 'hombros', 'abdominales', 'triceps']),
  s('Abdominales', 3.8, 'NONE', ['abdominales'], [], undefined, ['abdominales.superior']),
  s('Elevaciones de piernas', 3.8, 'NONE', ['abdominales'], [], undefined, ['abdominales.inferior']),
  // Abdominales por partes: el recto se contrae casi entero; arriba trabaja algo más al subir el tronco y abajo, al subir la pelvis.
  s('Abdominales con peso en el pecho', 3.8, 'DUMBBELLS', ['abdominales'], [], undefined, ['abdominales.superior']),
  s('Crunch en polea', 3.8, 'GYM', ['abdominales'], [], undefined, ['abdominales.superior']),
  s('Crunch inverso', 3.8, 'NONE', ['abdominales'], [], undefined, ['abdominales.inferior']),
  s('Elevación de piernas colgado', 3.8, 'GYM', ['abdominales'], ['antebrazos'], undefined, ['abdominales.inferior']),
  s('Giros rusos', 3.8, 'NONE', ['abdominales'], [], undefined, ['abdominales.oblicuos']),
  s('Abdominales en bicicleta', 3.8, 'NONE', ['abdominales'], [], undefined, ['abdominales.oblicuos', 'abdominales.superior']),
  s('Leñador en polea', 3.8, 'GYM', ['abdominales'], ['hombros'], undefined, ['abdominales.oblicuos']),
  // Trapecio por partes (Ekstrom 2003): arriba, encoger; en medio, juntar omóplatos con los brazos en T; abajo, brazos en Y.
  s('Encogimientos de hombros con mancuernas', 3.5, 'DUMBBELLS', ['trapecio'], ['antebrazos'], undefined, ['trapecio.superior']),
  s('Encogimientos de hombros con barra', 3.5, 'GYM', ['trapecio'], ['antebrazos'], undefined, ['trapecio.superior']),
  s('Encogimientos de hombros con una mochila cargada', 3.5, 'NONE', ['trapecio'], ['antebrazos'], undefined, ['trapecio.superior']),
  s('Elevación en T tumbado boca abajo', 3.5, 'NONE', ['trapecio'], ['hombros'], undefined, ['trapecio.medio', 'hombros.posterior']),
  s('Remo con banda con los codos abiertos', 3.5, 'OTHER', ['trapecio'], ['hombros', 'biceps'], undefined, ['trapecio.medio', 'hombros.posterior']),
  s('Elevación en Y tumbado boca abajo', 3.5, 'NONE', ['trapecio'], ['hombros'], undefined, ['trapecio.inferior']),
  s('Deslizamiento de brazos en la pared', 3.5, 'NONE', ['trapecio'], ['hombros'], undefined, ['trapecio.inferior']),
  s('Elevación en Y en polea', 3.5, 'GYM', ['trapecio'], ['hombros'], undefined, ['trapecio.inferior']),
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
  s('Remo en polea', 5.0, 'GYM', ['dorsales', 'trapecio'], ['biceps', 'hombros', 'antebrazos'], undefined, ['trapecio.medio', 'hombros.posterior']),
  s('Curl femoral', 3.5, 'GYM', ['isquios'], ['gemelos']),
  s('Extensión de cuádriceps', 3.5, 'GYM', ['cuadriceps']),
  s('Sentadilla hack', 5.0, 'GYM', ['cuadriceps'], ['gluteos'], undefined, ['cuadriceps.lateral', 'cuadriceps.interno', 'gluteos.mayor']),
  s('Sentadilla con barra', 6.0, 'GYM', ['cuadriceps', 'gluteos'], ['lumbares', 'isquios', 'abdominales'], undefined, ['gluteos.mayor']),
  s('Peso muerto con barra', 6.0, 'GYM', ['gluteos', 'lumbares', 'isquios'], ['cuadriceps', 'trapecio', 'antebrazos', 'dorsales'], undefined, ['gluteos.mayor']),
  s('Press militar con barra', 6.0, 'GYM', ['hombros'], ['triceps', 'trapecio'], undefined, ['hombros.anterior', 'hombros.lateral']),
  // ── Por partes: pecho superior e inferior, deltoides anterior y posterior, glúteo medio, cuello ──
  s('Press inclinado con mancuernas', 5.0, 'DUMBBELLS', ['pecho'], ['hombros', 'triceps'], undefined, ['pecho.superior', 'hombros.anterior']),
  s('Flexiones con pies elevados', 8.0, 'NONE', ['pecho', 'triceps'], ['hombros', 'abdominales'], undefined, ['pecho.superior', 'hombros.anterior']),
  s('Aperturas con mancuernas', 3.5, 'DUMBBELLS', ['pecho'], ['hombros'], undefined, ['pecho.medio', 'hombros.anterior']),
  s('Aperturas inclinadas con mancuernas', 3.5, 'DUMBBELLS', ['pecho'], ['hombros'], undefined, ['pecho.superior', 'hombros.anterior']),
  s('Cruce de poleas de abajo arriba', 3.5, 'GYM', ['pecho'], ['hombros'], undefined, ['pecho.superior', 'hombros.anterior']),
  s('Cruce de poleas', 3.5, 'GYM', ['pecho'], ['hombros'], undefined, ['pecho.medio', 'hombros.anterior']),
  s('Flexiones con manos elevadas', 3.8, 'NONE', ['pecho', 'triceps'], ['hombros'], undefined, ['pecho.inferior', 'hombros.anterior']),
  s('Elevaciones frontales', 3.5, 'DUMBBELLS', ['hombros'], [], undefined, ['hombros.anterior']),
  s('Press Arnold', 5.0, 'DUMBBELLS', ['hombros'], ['triceps', 'trapecio'], undefined, ['hombros.anterior', 'hombros.lateral']),
  s('Pájaros con mancuernas', 3.5, 'DUMBBELLS', ['hombros'], ['trapecio', 'dorsales'], undefined, ['hombros.posterior']),
  s('Face pull (tirón a la cara)', 3.5, 'GYM', ['hombros'], ['trapecio'], undefined, ['hombros.posterior', 'trapecio.medio']),
  s('Elevaciones laterales con botellas de agua', 3.5, 'NONE', ['hombros'], ['trapecio'], undefined, ['hombros.lateral']),
  s('Pájaros en máquina', 3.5, 'GYM', ['hombros'], ['trapecio'], undefined, ['hombros.posterior']),
  s('Separar la banda con los brazos estirados', 3.5, 'OTHER', ['hombros'], ['trapecio'], undefined, ['hombros.posterior']),
  s('Hip thrust', 6.0, 'GYM', ['gluteos'], ['isquios', 'cuadriceps'], undefined, ['gluteos.mayor']),
  s('Patada de glúteo', 3.5, 'NONE', ['gluteos'], ['isquios', 'lumbares'], undefined, ['gluteos.mayor']),
  s('Abducción de cadera tumbado', 3.5, 'NONE', ['gluteos'], [], undefined, ['gluteos.medio', 'gluteos.menor']),
  s('Abducción tumbado con la punta del pie hacia dentro', 3.5, 'NONE', ['gluteos'], [], undefined, ['gluteos.menor', 'gluteos.medio']),
  s('Rotación interna de cadera con banda', 3.5, 'OTHER', ['gluteos'], [], undefined, ['gluteos.menor']),
  s('Almeja con banda', 3.5, 'OTHER', ['gluteos'], [], undefined, ['gluteos.medio']),
  s('Pasos laterales con banda', 3.8, 'OTHER', ['gluteos'], ['cuadriceps'], undefined, ['gluteos.medio', 'gluteos.menor']),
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
  s('Máquina de abductores', 3.5, 'GYM', ['gluteos'], [], undefined, ['gluteos.medio', 'gluteos.menor']),
  s('Abducción de cadera de pie en polea', 3.5, 'GYM', ['gluteos'], [], undefined, ['gluteos.medio', 'gluteos.menor']),
  s('Almeja invertida', 3.5, 'NONE', ['gluteos'], [], undefined, ['gluteos.menor']),
  s('Puente de glúteo a una pierna', 3.8, 'NONE', ['gluteos'], ['isquios', 'lumbares'], undefined, ['gluteos.mayor', 'gluteos.medio']),
  // ── Músculos que tenían poco o nada propio: antebrazos, bíceps, tríceps, dorsales, lumbares, isquios, gemelos y cuello ──
  // Antebrazos (antes solo salían de apoyo): doblar y estirar la muñeca, y agarre.
  s('Curl de muñeca con mancuernas', 3.5, 'DUMBBELLS', ['antebrazos']),
  s('Curl de muñeca inverso con mancuernas', 3.5, 'DUMBBELLS', ['antebrazos']),
  s('Curl de muñeca con barra', 3.5, 'GYM', ['antebrazos']),
  s('Curl inverso con barra', 3.5, 'GYM', ['antebrazos', 'biceps']),
  s('Colgarse de una barra', 3.5, 'NONE', ['antebrazos'], ['dorsales', 'hombros'], 1),
  s('Apretar una pelota o una toalla', 2.5, 'NONE', ['antebrazos'], [], 1),
  s('Curl de muñeca con una botella de agua', 3.5, 'NONE', ['antebrazos']),
  s('Curl de muñeca inverso con una botella de agua', 3.5, 'NONE', ['antebrazos']),
  s('Girar la muñeca con un martillo', 2.5, 'NONE', ['antebrazos']),
  s('Flexiones sobre las yemas de los dedos', 8.0, 'NONE', ['antebrazos', 'pecho'], ['triceps', 'hombros'], undefined, ['pecho.medio']),
  s('Enrollar una cuerda con peso', 3.5, 'OTHER', ['antebrazos'], ['hombros']),
  s('Abrir los dedos contra una goma', 2.5, 'OTHER', ['antebrazos']),
  s('Colgarse de una toalla', 3.5, 'OTHER', ['antebrazos'], ['dorsales', 'hombros'], 1),
  s('Curl de muñeca en polea', 3.5, 'GYM', ['antebrazos']),
  s('Sujetar discos con los dedos (pinza)', 3.5, 'GYM', ['antebrazos'], [], 1),
  s('Paseo del granjero', 6.0, 'DUMBBELLS', ['antebrazos', 'trapecio'], ['abdominales', 'gluteos'], 1, ['trapecio.superior']),
  // Bíceps
  s('Curl martillo con mancuernas', 3.5, 'DUMBBELLS', ['biceps', 'antebrazos']),
  s('Curl concentrado con mancuerna', 3.5, 'DUMBBELLS', ['biceps'], ['antebrazos']),
  s('Curl de bíceps con barra', 3.5, 'GYM', ['biceps'], ['antebrazos']),
  s('Curl de bíceps en polea', 3.5, 'GYM', ['biceps'], ['antebrazos']),
  s('Curl de bíceps con banda', 3.5, 'OTHER', ['biceps'], ['antebrazos']),
  s('Curl de bíceps con una mochila cargada', 3.5, 'NONE', ['biceps'], ['antebrazos']),
  s('Dominadas con las palmas hacia ti', 8.0, 'NONE', ['biceps', 'dorsales'], ['antebrazos', 'trapecio']),
  // Tríceps
  s('Extensión de tríceps en polea', 3.5, 'GYM', ['triceps']),
  s('Press francés con barra', 3.5, 'GYM', ['triceps']),
  s('Patada de tríceps con mancuerna', 3.5, 'DUMBBELLS', ['triceps'], ['hombros']),
  s('Fondos en banco', 3.8, 'NONE', ['triceps'], ['pecho', 'hombros']),
  s('Flexiones diamante', 8.0, 'NONE', ['triceps', 'pecho'], ['hombros', 'abdominales'], undefined, ['pecho.medio']),
  // Dorsales
  s('Remo invertido bajo una mesa', 8.0, 'NONE', ['dorsales', 'trapecio'], ['biceps', 'hombros', 'antebrazos'], undefined, ['trapecio.medio', 'hombros.posterior']),
  s('Remo con una mochila cargada', 5.0, 'NONE', ['dorsales'], ['trapecio', 'biceps', 'hombros', 'antebrazos'], undefined, ['hombros.posterior']),
  s('Remo con barra', 6.0, 'GYM', ['dorsales', 'trapecio'], ['biceps', 'lumbares', 'hombros', 'antebrazos'], undefined, ['trapecio.medio', 'hombros.posterior']),
  s('Jalón con los brazos rectos en polea', 3.5, 'GYM', ['dorsales'], ['triceps']),
  s('Pullover con mancuerna', 3.5, 'DUMBBELLS', ['dorsales'], ['pecho', 'triceps']),
  s('Remo con banda', 3.5, 'OTHER', ['dorsales'], ['trapecio', 'biceps', 'hombros'], undefined, ['hombros.posterior']),
  // Lumbares
  s('Buenos días sin peso', 3.5, 'NONE', ['lumbares', 'isquios'], ['gluteos'], undefined, ['gluteos.mayor']),
  s('Brazo y pierna contrarios a cuatro apoyos', 3.5, 'NONE', ['lumbares'], ['gluteos', 'abdominales', 'hombros'], undefined, ['gluteos.mayor']),
  s('Extensión lumbar en banco', 3.5, 'GYM', ['lumbares'], ['gluteos', 'isquios'], undefined, ['gluteos.mayor']),
  // Isquios
  s('Peso muerto rumano con mancuernas', 6.0, 'DUMBBELLS', ['isquios', 'gluteos'], ['lumbares', 'antebrazos'], undefined, ['gluteos.mayor']),
  s('Peso muerto rumano con barra', 6.0, 'GYM', ['isquios', 'gluteos'], ['lumbares', 'antebrazos', 'trapecio'], undefined, ['gluteos.mayor']),
  s('Peso muerto a una pierna', 3.8, 'NONE', ['isquios', 'gluteos'], ['lumbares'], undefined, ['gluteos.mayor', 'gluteos.medio']),
  s('Curl femoral deslizando los talones', 3.8, 'NONE', ['isquios'], ['gluteos'], undefined, ['gluteos.mayor']),
  s('Curl nórdico', 8.0, 'NONE', ['isquios'], ['gluteos', 'gemelos']),
  s('Curl femoral con banda', 3.5, 'OTHER', ['isquios'], ['gemelos']),
  // Cuádriceps y gemelos
  s('Sentadilla isométrica en la pared', 3.8, 'NONE', ['cuadriceps'], ['gluteos'], 1),
  s('Subir a un banco', 5.0, 'NONE', ['cuadriceps', 'gluteos'], ['isquios', 'gemelos'], undefined, ['gluteos.mayor']),
  s('Elevaciones de gemelos a una pierna', 3.5, 'NONE', ['gemelos']),
  s('Elevaciones de gemelos con mancuernas', 3.5, 'DUMBBELLS', ['gemelos']),
  s('Elevaciones de gemelos en máquina', 3.5, 'GYM', ['gemelos']),
  s('Elevaciones de gemelos sentado', 3.5, 'GYM', ['gemelos']),
  // Cuádriceps por partes: el centro (recto femoral) pide estirar la rodilla sin doblar la cadera; la lágrima, mucha flexión o el tramo final.
  s('Sentadilla sissy', 5.0, 'NONE', ['cuadriceps'], [], undefined, ['cuadriceps.recto']),
  s('Extensión de rodilla sentado', 3.5, 'NONE', ['cuadriceps'], [], undefined, ['cuadriceps.recto']),
  s('Elevación de pierna recta tumbado', 3.5, 'NONE', ['cuadriceps'], [], undefined, ['cuadriceps.recto']),
  s('Extensión de cuádriceps con banda', 3.5, 'OTHER', ['cuadriceps'], [], undefined, ['cuadriceps.recto']),
  s('Sentadilla con los talones elevados', 5.0, 'NONE', ['cuadriceps'], ['gluteos'], undefined, ['cuadriceps.interno', 'cuadriceps.lateral', 'gluteos.mayor']),
  s('Bajada lenta de escalón', 5.0, 'NONE', ['cuadriceps'], ['gluteos'], undefined, ['cuadriceps.interno', 'cuadriceps.lateral', 'gluteos.medio']),
  s('Extensión final de rodilla con banda', 3.5, 'OTHER', ['cuadriceps'], [], undefined, ['cuadriceps.interno']),
  // Tibial anterior: la espinilla. Sube la punta del pie.
  s('Elevación de puntas apoyado en la pared', 3.5, 'NONE', ['tibial']),
  s('Caminar de talones', 3.5, 'NONE', ['tibial']),
  s('Elevación de puntas con banda', 3.5, 'OTHER', ['tibial']),
  s('Elevación de puntas con mancuerna', 3.5, 'DUMBBELLS', ['tibial']),
  // Aductores: la cara interna del muslo. Cierran las piernas y sujetan la pelvis; se cargan en fútbol, patinaje y sentadillas anchas.
  s('Plancha Copenhague', 3.8, 'NONE', ['aductores'], ['abdominales'], 1, ['abdominales.oblicuos']),
  s('Apretar un balón entre las rodillas', 2.5, 'NONE', ['aductores'], [], 1),
  s('Elevación de la pierna de abajo tumbado de lado', 3.5, 'NONE', ['aductores']),
  s('Zancada lateral', 5.0, 'NONE', ['aductores', 'cuadriceps'], ['gluteos'], undefined, ['gluteos.medio']),
  s('Máquina de aductores', 3.5, 'GYM', ['aductores']),
  s('Aducción de cadera en polea', 3.5, 'GYM', ['aductores']),
  s('Aducción de cadera con banda', 3.5, 'OTHER', ['aductores']),
  // Cuello: tres o más por parte, siempre suave (el peso de la cabeza o una banda floja).
  s('Cuello: levantar la cabeza tumbado boca arriba', 2.5, 'NONE', ['cuello'], [], undefined, ['cuello.delante']),
  s('Cuello: empujar la frente contra una banda', 2.5, 'OTHER', ['cuello'], [], 1, ['cuello.delante']),
  s('Cuello: levantar la cabeza tumbado de lado', 2.5, 'NONE', ['cuello'], [], undefined, ['cuello.lados']),
  s('Cuello: empujar la sien contra una banda', 2.5, 'OTHER', ['cuello'], [], 1, ['cuello.lados']),
  s('Cuello: levantar la cabeza tumbado boca abajo', 2.5, 'NONE', ['cuello'], ['trapecio'], undefined, ['cuello.detras']),
  s('Cuello: empujar la nuca contra una banda', 2.5, 'OTHER', ['cuello'], ['trapecio'], 1, ['cuello.detras']),
  // ── Estiramientos (para después de entrenar; no suman carga) ──
  // Pecho y hombros
  st('Estiramiento de pecho en la puerta', ['pecho'], ['pecho.medio'], [
    'Apoya el antebrazo en el marco de una puerta, con el codo a la altura del hombro.',
    'Da un paso adelante y gira el tronco hacia el lado contrario hasta notar que tira el pecho.',
    'A esa altura estira el centro del pecho. Cambia de lado.']),
  st('Estiramiento de pecho en la puerta: codo bajo', ['pecho'], ['pecho.superior'], [
    'Apoya la mano y el antebrazo en el marco con el codo por debajo del hombro, a la altura de las costillas.',
    'Da un paso adelante y gira el tronco hacia el lado contrario.',
    'Se nota arriba, bajo la clavícula: son las fibras que suben hacia ella. Cambia de lado.']),
  st('Estiramiento de pecho en la puerta: codo alto', ['pecho'], ['pecho.inferior'], [
    'Apoya el antebrazo en el marco con el codo por encima del hombro, a la altura de la frente.',
    'Da un paso adelante y deja que el pecho avance y baje un poco.',
    'Se nota en el borde de abajo del pecho, hacia las costillas. Cambia de lado.']),
  st('Estiramiento de pecho y hombro con manos atrás', ['pecho', 'hombros'], ['pecho.superior', 'hombros.anterior'], [
    'De pie, entrelaza las manos detrás de la espalda.',
    'Estira los brazos y sepáralos del cuerpo, sacando pecho y juntando los omóplatos.',
    'No arquees la zona lumbar ni adelantes la cabeza.']),
  st('Estiramiento de hombro cruzado', ['hombros'], ['hombros.posterior'], [
    'Cruza un brazo estirado por delante del pecho.',
    'Con la otra mano, acércalo a ti empujando por encima del codo.',
    'El hombro, bajo y lejos de la oreja: se nota en su parte de atrás.']),
  st('Estiramiento de hombro: brazo por detrás de la espalda', ['hombros'], ['hombros.lateral'], [
    'De pie, lleva un brazo por detrás de la espalda y coge esa muñeca con la otra mano.',
    'Tira de ella hacia el lado contrario, sin girar el tronco.',
    'Inclina un poco la cabeza hacia ese mismo lado: se nota en el lado del hombro. Cambia de lado.']),
  // Brazos
  st('Estiramiento de bíceps en la pared', ['biceps'], [], [
    'De pie junto a una pared, apoya la palma detrás de ti a la altura del hombro, con el brazo estirado.',
    'Gira el cuerpo despacio hacia el lado contrario.',
    'Se nota en la cara de delante del brazo y en el hombro. Cambia de lado.']),
  st('Estiramiento de tríceps tras la cabeza', ['triceps'], [], [
    'Sube un brazo y dobla el codo: la mano cae entre los omóplatos.',
    'Con la otra mano, empuja el codo suave hacia atrás y hacia dentro.',
    'Costillas abajo, sin arquear la espalda. Cambia de lado.']),
  st('Estiramiento de antebrazos: dedos hacia ti', ['antebrazos'], [], [
    'Estira un brazo al frente con la palma hacia arriba.',
    'Con la otra mano, lleva los dedos hacia abajo y hacia ti.',
    'Repite con la palma hacia abajo para estirar la otra cara del antebrazo.']),
  // Espalda
  st('Estiramiento lumbar: rodillas al pecho', ['lumbares'], [], [
    'Tumbado boca arriba, lleva las dos rodillas al pecho y abrázalas.',
    'Deja que la zona lumbar se redondee y se apoye en el suelo.',
    'Respira lento; puedes mecerte suave a los lados.']),
  st('Estiramiento lumbar: postura del niño', ['lumbares', 'dorsales'], [], [
    'De rodillas, siéntate sobre los talones y lleva el tronco adelante.',
    'Brazos estirados al frente y la frente hacia el suelo.',
    'Suelta el aire y deja caer el peso atrás: se alarga toda la espalda.']),
  st('Estiramiento lumbar: giro tumbado', ['lumbares', 'gluteos'], [], [
    'Tumbado boca arriba con los brazos en cruz, dobla una rodilla y crúzala al otro lado.',
    'Los dos hombros siguen pegados al suelo; mira hacia el lado contrario.',
    'Sin empujar la rodilla: deja que caiga por su peso. Cambia de lado.']),
  st('Estiramiento de antebrazos: dorso de la mano hacia ti', ['antebrazos'], [], [
    'Estira un brazo al frente con la palma hacia abajo y deja caer la mano.',
    'Con la otra mano, lleva el dorso de la mano hacia ti, con el codo estirado.',
    'Se nota por la cara de arriba del antebrazo: la que se carga con el ratón y el teclado.']),
  st('Estiramiento de antebrazos: palmas en la mesa', ['antebrazos'], [], [
    'De pie ante una mesa, apoya las palmas con los dedos apuntando hacia ti.',
    'Con los codos estirados, echa el cuerpo un poco hacia atrás sin despegar las palmas.',
    'Se nota en la cara interna del antebrazo. Suave: la muñeca no debe doler.']),
  st('Estiramiento de bíceps: manos atrás sentado', ['biceps'], [], [
    'Sentado en el suelo, rodillas dobladas y manos apoyadas detrás, con los dedos hacia atrás.',
    'Desliza la cadera hacia los pies sin mover las manos.',
    'Se nota en el bíceps y en la parte de delante del hombro.']),
  st('Estiramiento de tríceps con toalla', ['triceps'], [], [
    'Coge una toalla con una mano y déjala caer por detrás de la espalda, con el codo apuntando al techo.',
    'Con la otra mano, cógela por abajo y tira suave hacia el suelo.',
    'Se nota en la parte de atrás del brazo de arriba. Cambia de lado.']),
  st('Estiramiento de gemelos: rodilla doblada', ['gemelos'], [], [
    'Como el de la pared, con una pierna atrás y el talón en el suelo.',
    'Dobla un poco la rodilla de atrás sin despegar el talón.',
    'Se nota más abajo, cerca del tendón de Aquiles: es el sóleo.']),
  st('Estiramiento del core: esfinge con respiración', ['abdominales', 'lumbares'], ['abdominales.profundo'], [
    'Tumbado boca abajo, apóyate en los antebrazos con los codos bajo los hombros.',
    'Deja la cadera en el suelo y coge aire hinchando el vientre contra el suelo.',
    'Suelta el aire despacio y relaja la cintura. Cinco o seis respiraciones.']),
  st('Estiramiento lumbar: gato y vaca', ['lumbares', 'abdominales'], ['abdominales.profundo'], [
    'A cuatro apoyos, redondea la espalda hacia el techo metiendo la barbilla.',
    'Después deja bajar el vientre y mira al frente, sin forzar.',
    'Alterna despacio, con la respiración: aquí no se aguanta, se mueve.']),
  st('Estiramiento de dorsales agarrado a un marco', ['dorsales'], [], [
    'Agárrate con las dos manos a un marco de puerta o a una barra, a la altura de la cintura.',
    'Echa la cadera atrás y deja colgar el pecho entre los brazos.',
    'Se nota en los costados. Lleva la cadera a un lado para cargar más ese costado.']),
  st('Estiramiento de dorsales: inclinación lateral', ['dorsales'], [], [
    'De pie, sube un brazo y agarra esa muñeca con la otra mano.',
    'Inclínate hacia el lado contrario tirando suave de la muñeca.',
    'Sin girar el tronco ni sacar la cadera. Cambia de lado.']),
  st('Estiramiento de trapecio: mirada a la axila', ['trapecio', 'cuello'], ['trapecio.superior', 'cuello.detras'], [
    'Sentado, gira la cabeza a medio camino hacia un lado y baja la barbilla, como mirando a la axila.',
    'La mano de ese lado acompaña la cabeza, sin tirar.',
    'El otro hombro, abajo: puedes agarrarte al asiento. Cambia de lado.']),
  st('Estiramiento de trapecio medio: abrazo redondeando la espalda', ['trapecio'], ['trapecio.medio'], [
    'De pie o sentado, abrázate cogiendo cada hombro con la mano contraria (o entrelaza las manos al frente).',
    'Redondea la parte alta de la espalda y separa los omóplatos, como si empujaras algo con ella.',
    'Barbilla al pecho y respira hacia la espalda: se nota entre los omóplatos.']),
  st('Estiramiento de trapecio inferior: enhebrar la aguja', ['trapecio'], ['trapecio.inferior', 'trapecio.medio'], [
    'A cuatro apoyos, pasa un brazo por debajo del otro, con la palma hacia arriba.',
    'Apoya ese hombro y la sien en el suelo y deja que el tronco gire.',
    'Se nota en media espalda, junto al omóplato. Cambia de lado.']),
  st('Estiramiento de oblicuos: inclinación lateral con el brazo arriba', ['abdominales'], ['abdominales.oblicuos'], [
    'De pie, pies al ancho de la cadera; sube un brazo pegado a la oreja.',
    'Inclínate hacia el lado contrario sin girar el tronco ni adelantar la cadera.',
    'Se nota en el costado, de las costillas a la cadera. Cambia de lado.']),
  st('Estiramiento de abdominales: cobra', ['abdominales'], ['abdominales.superior', 'abdominales.inferior'], [
    'Tumbado boca abajo, con las manos bajo los hombros.',
    'Empuja y levanta el pecho dejando la cadera en el suelo.',
    'Sube solo hasta donde la zona lumbar no moleste; hombros lejos de las orejas.']),
  // Glúteos y piernas
  st('Estiramiento de glúteo: tobillo sobre la rodilla', ['gluteos'], ['gluteos.mayor'], [
    'Tumbado boca arriba, cruza un tobillo sobre la rodilla contraria.',
    'Agarra el muslo de la pierna de abajo y tráelo hacia el pecho.',
    'Se nota en el glúteo de la pierna cruzada. Cabeza y hombros, apoyados. Cambia de lado.']),
  st('Estiramiento de glúteo: postura de la paloma', ['gluteos'], ['gluteos.mayor', 'gluteos.medio'], [
    'Desde cuatro apoyos, lleva una rodilla adelante, hacia la mano de su lado, y estira la otra pierna atrás.',
    'Con la cadera mirando al frente, baja el tronco sobre la pierna doblada hasta donde llegues.',
    'Si molesta la rodilla, cámbialo por el de tobillo sobre la rodilla.']),
  st('Estiramiento de glúteo sentado: rodilla al pecho', ['gluteos'], ['gluteos.medio'], [
    'Sentado en el suelo con una pierna estirada, cruza el otro pie por encima y apóyalo junto a la rodilla.',
    'Abraza la rodilla doblada y llévala hacia el hombro contrario, con la espalda recta.',
    'Se nota en el lateral de la cadera. Cambia de lado.']),
  st('Estiramiento de cadera lateral: pierna cruzada por detrás', ['gluteos'], ['gluteos.menor', 'gluteos.medio'], [
    'De pie junto a una pared, cruza la pierna de ese lado por detrás de la otra.',
    'Deja caer la cadera hacia la pared e inclina el tronco hacia el lado contrario.',
    'Se nota en el lateral de la cadera, por delante del glúteo. Cambia de lado.']),
  st('Estiramiento de isquios tumbado', ['isquios'], [], [
    'Tumbado boca arriba, sube una pierna y agárrala por detrás del muslo (o pasa una toalla por el pie).',
    'Estira la rodilla poco a poco hasta notar la parte de atrás del muslo.',
    'La otra pierna y la cadera no se despegan del suelo. Cambia de lado.']),
  st('Estiramiento de isquios de pie', ['isquios'], [], [
    'De pie, adelanta un pie y apoya el talón con esa pierna estirada.',
    'Lleva la cadera atrás y baja el pecho con la espalda recta.',
    'No redondees la espalda para llegar más lejos. Cambia de lado.']),
  st('Estiramiento de cuádriceps de pie', ['cuadriceps'], ['cuadriceps.lateral', 'cuadriceps.recto', 'cuadriceps.interno'], [
    'De pie, apoyado en una pared, dobla una rodilla y coge ese tobillo por detrás.',
    'Lleva el talón hacia el glúteo con las rodillas juntas.',
    'Empuja la cadera un poco adelante sin arquear la espalda. Cambia de lado.']),
  st('Estiramiento de cadera en zancada', ['cuadriceps'], ['cuadriceps.recto'], [
    'Apoya una rodilla en el suelo y adelanta el otro pie, como en una zancada.',
    'Aprieta el glúteo de la pierna de atrás y lleva la cadera adelante, con el tronco erguido.',
    'Se nota en la ingle y en la cara de delante del muslo de atrás. Cambia de lado.']),
  st('Estiramiento de cuádriceps tumbado de lado', ['cuadriceps'], ['cuadriceps.lateral', 'cuadriceps.interno'], [
    'Tumbado de lado, dobla la rodilla de arriba y coge ese tobillo con la mano.',
    'Lleva el talón al glúteo con las rodillas juntas, sin arquear la espalda.',
    'Se nota en todo el muslo por delante. Cambia de lado.']),
  st('Estiramiento de tibial: sentado sobre los talones', ['tibial'], [], [
    'De rodillas, con los empeines apoyados en el suelo, siéntate despacio sobre los talones.',
    'Echa el peso un poco atrás hasta notar el estiramiento en la espinilla y el empeine.',
    'Si molestan las rodillas, hazlo de pie.']),
  st('Estiramiento de tibial de pie', ['tibial'], [], [
    'De pie, apoyado en una pared, lleva un pie atrás y apoya el empeine en el suelo.',
    'Dobla un poco la rodilla de delante y empuja el empeine de atrás hacia el suelo.',
    'Se nota en la parte de delante de la espinilla. Cambia de lado.']),
  st('Estiramiento de aductores: mariposa', ['aductores'], [], [
    'Sentado, junta las plantas de los pies y deja caer las rodillas a los lados.',
    'Con la espalda larga, inclínate un poco hacia delante desde la cadera.',
    'Sin rebotar ni empujar las rodillas con las manos: se nota en la ingle.']),
  st('Estiramiento de aductores: zancada lateral baja', ['aductores'], [], [
    'De pie con las piernas muy abiertas, dobla una rodilla y deja la otra pierna estirada.',
    'Lleva el peso hacia la rodilla doblada, con el pie de la pierna estirada mirando al frente.',
    'Se nota en la cara interna del muslo estirado. Cambia de lado.']),
  st('Estiramiento de gemelos en la pared', ['gemelos'], [], [
    'Manos en la pared y una pierna atrás, estirada, con el talón en el suelo.',
    'Dobla la rodilla de delante y acerca la cadera a la pared.',
    'Si doblas un poco la rodilla de atrás, el estiramiento baja hacia el tendón de Aquiles. Cambia de lado.']),
  // Cuello
  st('Estiramiento de cuello: oreja al hombro', ['cuello', 'trapecio'], ['cuello.lados', 'trapecio.superior'], [
    'Sentado o de pie, deja caer la oreja hacia el hombro sin subir ese hombro.',
    'El otro brazo cuelga y tira suave hacia el suelo.',
    'Sin tirar de la cabeza con la mano: basta su peso. Cambia de lado.']),
  st('Estiramiento de cuello: barbilla al pecho', ['cuello'], ['cuello.detras'], [
    'Con la espalda recta, baja la barbilla hacia el pecho.',
    'Se nota en la nuca y en la parte alta de la espalda.',
    'Sin rebotes ni empujar con las manos.']),
  st('Estiramiento de cuello: barbilla al techo', ['cuello'], ['cuello.delante'], [
    'Sentado y con la espalda recta, sube la barbilla despacio hasta mirar al techo.',
    'Cierra la boca y adelanta un poco la mandíbula: se nota por delante del cuello.',
    'No dejes caer la cabeza atrás: súbela solo hasta donde no moleste la nuca.']),
  st('Estiramiento de cuello: giro a cada lado', ['cuello'], ['cuello.lados'], [
    'Gira la cabeza despacio hacia un hombro, hasta donde llegue sin forzar.',
    'Aguanta, vuelve al centro y gira al otro lado.',
    'La barbilla se mantiene a la misma altura.']),
  // ── Calentamientos (antes de entrenar; movilidad suave, no suman carga) ──
  wu('Calentamiento de pecho: abrazos y aperturas', ['pecho'], [], [
    'De pie, abre los brazos en cruz y ciérralos abrazándote, alternando el brazo que queda arriba.',
    'Cada vez abre un poco más, sin tirones.',
    'Unas 15 repeticiones a ritmo cómodo.']),
  wu('Calentamiento de hombros: círculos de brazos', ['hombros'], [], [
    'De pie, brazos estirados a los lados.',
    'Dibuja círculos pequeños y ve agrandándolos; después, en el otro sentido.',
    'Hombros lejos de las orejas. Unos 10 círculos por sentido.']),
  wu('Calentamiento de brazos: flexión y extensión de codos', ['biceps', 'triceps'], [], [
    'De pie, con los codos pegados al cuerpo.',
    'Dobla los codos llevando las manos a los hombros y estíralos del todo apretando detrás del brazo.',
    'Sin peso y sin prisa, unas 15 repeticiones.']),
  wu('Calentamiento de muñecas: círculos', ['antebrazos'], [], [
    'Entrelaza las manos o cierra los puños.',
    'Gira las muñecas en círculos amplios, primero en un sentido y luego en el otro.',
    'Termina abriendo y cerrando las manos con fuerza unas 10 veces.']),
  wu('Calentamiento de tronco: giros de pie', ['abdominales'], [], [
    'De pie, pies al ancho de la cadera y brazos sueltos.',
    'Gira el tronco a un lado y al otro dejando que los brazos acompañen.',
    'La cadera mira al frente; sube el ritmo poco a poco durante 30 segundos.']),
  wu('Calentamiento de espalda: remo al aire', ['dorsales', 'trapecio'], [], [
    'De pie, brazos estirados al frente.',
    'Lleva los codos atrás juntando los omóplatos, como si remaras, y vuelve.',
    'Pecho alto y hombros bajos. Unas 15 repeticiones.']),
  wu('Calentamiento de trapecio: hombros arriba y atrás', ['trapecio'], [], [
    'De pie, brazos colgando.',
    'Sube los hombros hacia las orejas, llévalos atrás y bájalos, dibujando un círculo.',
    'Despacio, 10 veces hacia atrás y 10 hacia delante.']),
  wu('Calentamiento lumbar: bisagra de cadera sin peso', ['lumbares', 'isquios'], [], [
    'De pie, manos en la cadera y rodillas un poco dobladas.',
    'Lleva la cadera atrás e inclina el tronco con la espalda recta, hasta notar los isquios.',
    'Vuelve apretando los glúteos. Unas 12 repeticiones lentas.']),
  wu('Calentamiento de glúteos: puente suave', ['gluteos'], ['gluteos.mayor'], [
    'Tumbado boca arriba, rodillas dobladas y pies apoyados.',
    'Sube la cadera apretando los glúteos y baja controlando.',
    'Sin arquear la zona lumbar. Unas 12 repeticiones.']),
  wu('Calentamiento de cadera: pierna al lado de pie', ['gluteos'], ['gluteos.medio', 'gluteos.menor'], [
    'De pie, con una mano en la pared.',
    'Separa una pierna hacia el lado con la punta del pie mirando al frente y vuelve sin apoyarla.',
    'El tronco no se inclina. Unas 12 por pierna.']),
  wu('Calentamiento de piernas: sentadilla a medio recorrido', ['cuadriceps', 'gluteos'], [], [
    'Pies al ancho de los hombros.',
    'Baja solo hasta la mitad, con los talones apoyados, y sube.',
    'Cada repetición baja un poco más. Unas 12, sin peso.']),
  wu('Calentamiento de isquios: balanceo de pierna', ['isquios'], [], [
    'De pie, con una mano en la pared.',
    'Balancea una pierna estirada adelante y atrás, como un péndulo.',
    'Sube un poco más cada vez, sin tirones. Unas 12 por pierna.']),
  wu('Calentamiento de aductores: balanceo lateral de pierna', ['aductores'], [], [
    'De pie, agarrado a algo, balancea una pierna a un lado y cruzándola por delante.',
    'Recorrido corto al principio y cada vez algo mayor, sin tirones.',
    'Diez o doce por pierna, con el tronco quieto.']),
  wu('Calentamiento de gemelos: talones arriba', ['gemelos'], [], [
    'De pie, con las manos en una pared si hace falta.',
    'Ponte de puntillas y baja despacio.',
    'Unas 15 repeticiones y, para acabar, 20 segundos de saltitos muy bajos.']),
  wu('Calentamiento de tobillos: círculos y puntas arriba', ['tibial'], [], [
    'De pie, agarrado a algo, levanta un pie y haz diez círculos con el tobillo a cada lado.',
    'Después, con los dos pies en el suelo, sube las puntas y bájalas 15 veces.',
    'Sin prisa y sin dolor.']),
  wu('Calentamiento de cuello: medio círculo', ['cuello'], [], [
    'Sentado, lleva la barbilla al pecho.',
    'Rueda la cabeza despacio de un hombro al otro, por delante.',
    'Nunca hacia atrás. Unas 6 veces por lado.']),
  // ── Cardio ──
  c('Boxeo con saco', 5.5, 'OTHER', ['hombros', 'abdominales'], ['triceps', 'pecho', 'dorsales']),
  c('Boxeo sparring', 7.8, 'OTHER', ['hombros', 'abdominales'], ['triceps', 'gemelos', 'dorsales']),
  c('Correr suave', 8.3, 'NONE', ['gemelos', 'cuadriceps'], ['isquios', 'gluteos', 'tibial']),
  c('Correr rápido', 11.0, 'NONE', ['gemelos', 'isquios', 'cuadriceps'], ['gluteos', 'abdominales', 'tibial']),
  c('Caminar', 3.5, 'NONE', ['gemelos'], ['cuadriceps', 'gluteos']),
  c('Caminar rápido', 5.0, 'NONE', ['gemelos'], ['cuadriceps', 'gluteos', 'tibial']),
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

/** El catálogo base, con el «cómo se hace» de los ejercicios de fuerza que lo tienen escrito (`exerciseHowTo.ts`). */
export const EXERCISES: SeedExercise[] = BASE
  .map((e) => (e.howTo || !HOW_TO[e.name] ? e : { ...e, howTo: HOW_TO[e.name] }))
  // Partes de los músculos que la línea no detalla (`exerciseSupportParts.ts`), detrás de las suyas y sin repetir.
  .map((e) => (SUPPORT_PARTS[e.name] ? { ...e, parts: [...new Set([...e.parts, ...SUPPORT_PARTS[e.name]!])] } : e));
