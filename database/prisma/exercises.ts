// Catálogo base de ejercicios que siembra `seed.ts` (solo datos, para poder comprobarlos en un test sin sembrar).
// Los MET son valores APROXIMADOS del Compendium of Physical Activities (Ainsworth et al., 2011): calistenia
// vigorosa 8,0 · moderada 3,8 · sentadillas 5,0 · pesas 8-15 repeticiones 3,5 · pesas vigoroso 6,0 · saco de boxeo 5,5 ·
// sparring 7,8 · correr 8 km/h 8,3 · caminar 4,8 km/h 3,5… Donde el Compendium no tiene el ejercicio exacto (press,
// remos, pádel) se ha puesto el de la actividad más parecida. Son ORIENTATIVOS: sirven para comparar y sumar el día,
// no para medir un gasto real. Los músculos son ids de la lista cerrada de `shared` (MUSCLES).

export type SeedExercise = {
  name: string;
  kind: 'CARDIO' | 'STRENGTH';
  met: number;
  equipment: 'NONE' | 'DUMBBELLS' | 'GYM' | 'OTHER';
  primary: string[];
  secondary: string[];
  /** Segundos por repetición; solo se indica si no son los 3 por defecto (isométricos: 1). */
  secondsPerRep?: number;
};

const s = (name: string, met: number, equipment: SeedExercise['equipment'], primary: string[], secondary: string[] = [], secondsPerRep?: number): SeedExercise =>
  ({ name, kind: 'STRENGTH', met, equipment, primary, secondary, ...(secondsPerRep ? { secondsPerRep } : {}) });
const c = (name: string, met: number, equipment: SeedExercise['equipment'], primary: string[], secondary: string[] = []): SeedExercise =>
  ({ name, kind: 'CARDIO', met, equipment, primary, secondary });

export const EXERCISES: SeedExercise[] = [
  // ── Peso corporal ──
  s('Flexiones', 8.0, 'NONE', ['pecho', 'triceps'], ['hombros', 'abdominales']),
  s('Sentadillas', 5.0, 'NONE', ['cuadriceps', 'gluteos'], ['isquios', 'lumbares']),
  s('Zancadas', 5.0, 'NONE', ['cuadriceps', 'gluteos'], ['isquios', 'gemelos']),
  s('Plancha', 3.8, 'NONE', ['abdominales'], ['hombros', 'lumbares'], 1),
  s('Plancha lateral', 3.8, 'NONE', ['abdominales'], ['hombros'], 1),
  s('Dominadas', 8.0, 'NONE', ['dorsales', 'biceps'], ['antebrazos', 'trapecio']),
  s('Fondos', 8.0, 'NONE', ['triceps', 'pecho'], ['hombros']),
  s('Burpees', 8.0, 'NONE', ['cuadriceps', 'pecho'], ['hombros', 'triceps', 'abdominales', 'gluteos']),
  s('Abdominales', 3.8, 'NONE', ['abdominales']),
  s('Elevaciones de piernas', 3.8, 'NONE', ['abdominales']),
  s('Puente de glúteo', 3.5, 'NONE', ['gluteos'], ['isquios', 'lumbares']),
  s('Elevaciones de gemelos', 3.5, 'NONE', ['gemelos']),
  s('Superman', 3.5, 'NONE', ['lumbares'], ['gluteos']),
  s('Sentadilla sumo', 5.0, 'NONE', ['cuadriceps', 'gluteos'], ['isquios', 'lumbares']),
  s('Sentadilla búlgara', 5.0, 'NONE', ['cuadriceps', 'gluteos'], ['isquios', 'gemelos']),
  s('Sentadilla con salto', 8.0, 'NONE', ['cuadriceps', 'gluteos'], ['gemelos', 'isquios']),
  // ── Mancuernas ──
  s('Press de hombros con mancuernas', 5.0, 'DUMBBELLS', ['hombros'], ['triceps', 'trapecio']),
  s('Remo con mancuerna', 5.0, 'DUMBBELLS', ['dorsales'], ['biceps', 'trapecio', 'antebrazos']),
  s('Curl de bíceps con mancuernas', 3.5, 'DUMBBELLS', ['biceps'], ['antebrazos']),
  s('Peso muerto con mancuernas', 6.0, 'DUMBBELLS', ['isquios', 'gluteos', 'lumbares'], ['trapecio', 'antebrazos']),
  s('Press de pecho con mancuernas', 5.0, 'DUMBBELLS', ['pecho'], ['triceps', 'hombros']),
  s('Sentadilla goblet', 6.0, 'DUMBBELLS', ['cuadriceps', 'gluteos'], ['abdominales', 'isquios']),
  s('Elevaciones laterales', 3.5, 'DUMBBELLS', ['hombros'], ['trapecio']),
  s('Extensión de tríceps con mancuerna', 3.5, 'DUMBBELLS', ['triceps']),
  // Sentadilla y, al subir, press por encima de la cabeza en un solo gesto. Sin entrada propia en el Compendium: pesas vigoroso.
  s('Sentadilla con press (thruster)', 6.0, 'DUMBBELLS', ['cuadriceps', 'gluteos', 'hombros'], ['triceps', 'abdominales', 'isquios']),
  // ── Gimnasio ──
  s('Press de banca', 6.0, 'GYM', ['pecho'], ['triceps', 'hombros']),
  s('Prensa de piernas', 6.0, 'GYM', ['cuadriceps', 'gluteos'], ['isquios']),
  s('Jalón al pecho', 5.0, 'GYM', ['dorsales'], ['biceps', 'antebrazos']),
  s('Remo en polea', 5.0, 'GYM', ['dorsales'], ['biceps', 'trapecio']),
  s('Curl femoral', 3.5, 'GYM', ['isquios'], ['gemelos']),
  s('Extensión de cuádriceps', 3.5, 'GYM', ['cuadriceps']),
  s('Sentadilla con barra', 6.0, 'GYM', ['cuadriceps', 'gluteos'], ['isquios', 'lumbares', 'abdominales']),
  s('Peso muerto con barra', 6.0, 'GYM', ['isquios', 'gluteos', 'lumbares'], ['trapecio', 'antebrazos', 'dorsales']),
  s('Press militar con barra', 6.0, 'GYM', ['hombros'], ['triceps', 'trapecio']),
  // ── Cardio ──
  c('Boxeo con saco', 5.5, 'OTHER', ['hombros'], ['triceps', 'abdominales', 'dorsales', 'pecho']),
  c('Boxeo sparring', 7.8, 'OTHER', ['hombros'], ['triceps', 'abdominales', 'dorsales', 'gemelos']),
  c('Correr suave', 8.3, 'NONE', ['cuadriceps', 'gemelos'], ['isquios', 'gluteos']),
  c('Correr rápido', 11.0, 'NONE', ['cuadriceps', 'gemelos'], ['isquios', 'gluteos']),
  c('Caminar', 3.5, 'NONE', ['gemelos'], ['cuadriceps', 'gluteos']),
  c('Caminar rápido', 5.0, 'NONE', ['gemelos'], ['cuadriceps', 'gluteos']),
  c('Senderismo', 6.0, 'NONE', ['cuadriceps', 'gluteos'], ['gemelos', 'isquios']),
  c('Bicicleta', 7.5, 'OTHER', ['cuadriceps'], ['gluteos', 'gemelos', 'isquios']),
  c('Bicicleta estática', 6.8, 'GYM', ['cuadriceps'], ['gluteos', 'gemelos', 'isquios']),
  c('Elíptica', 5.0, 'GYM', ['cuadriceps', 'gluteos'], ['isquios', 'gemelos']),
  c('Comba', 11.8, 'OTHER', ['gemelos'], ['cuadriceps', 'hombros', 'antebrazos']),
  c('Natación', 5.8, 'OTHER', ['dorsales', 'hombros'], ['triceps', 'pecho', 'abdominales']),
  c('Remo en máquina', 7.0, 'GYM', ['dorsales', 'cuadriceps'], ['biceps', 'gluteos', 'lumbares']),
  c('HIIT', 8.0, 'NONE', ['cuadriceps', 'gluteos'], ['abdominales', 'hombros', 'pecho']),
  c('Yoga', 2.5, 'NONE', [], ['abdominales', 'lumbares', 'hombros']),
  c('Pilates', 3.0, 'NONE', ['abdominales'], ['lumbares', 'gluteos']),
  c('Pádel', 6.0, 'OTHER', ['cuadriceps', 'gemelos'], ['hombros', 'antebrazos', 'gluteos']),
  c('Fútbol', 7.0, 'OTHER', ['cuadriceps', 'gemelos'], ['isquios', 'gluteos']),
];
