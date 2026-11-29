// Asistente de rutinas: de las respuestas de la entrevista (objetivo, días, sitio, tiempo, nivel, músculos a reforzar)
// a una semana propuesta con ejercicios del catálogo. Cálculo puro y reglas fijas: no interviene ningún modelo y no
// guarda nada (la rutina solo existe cuando la persona la confirma con `routines.setRoutine`).
import {
  MUSCLE_LABEL, RoutinePlanInputSchema,
  type ExerciseAmount, type ExerciseDTO, type MuscleId, type PlanGoal, type PlanLevel, type PlanMinutes, type PlanPlace, type PlannedExerciseDTO,
  type RoutinePlanDTO, type RoutinePlanDayDTO, type RoutinePlanInput,
} from '@nutrition/shared';
import { LOAD_LEVELS, OPTIONAL_MUSCLES, WEEKLY_SETS_REFERENCE, entryKcal, levelsOf, muscleLoads } from './exercise';

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Lo que se sabe de la persona: qué ejercicios ha hecho hace poco (van delante) y su peso (para las kcal). */
export interface PlannerContext { usual: ReadonlySet<string>; bodyKg: number }

// ── Reparto de la semana ─────────────────────────────────────────────────────
// Cada tipo de día es una lista de músculos POR ORDEN de prioridad: se coge un ejercicio por músculo hasta llenar el
// tiempo, y si sobra sitio se da otra vuelta. Los tres «cuerpo entero» empiezan por músculos distintos para que con
// sesiones cortas no se repitan siempre los mismos.
type DayKind = 'FULL_A' | 'FULL_B' | 'FULL_C' | 'UPPER' | 'LOWER' | 'PUSH' | 'PULL';
const DAY_KINDS: Record<DayKind, { title: string; muscles: MuscleId[] }> = {
  FULL_A: { title: 'Cuerpo entero', muscles: ['cuadriceps', 'pecho', 'dorsales', 'hombros', 'abdominales', 'isquios', 'biceps', 'triceps', 'gluteos', 'gemelos'] },
  FULL_B: { title: 'Cuerpo entero', muscles: ['isquios', 'dorsales', 'pecho', 'gluteos', 'hombros', 'abdominales', 'triceps', 'biceps', 'cuadriceps', 'gemelos'] },
  FULL_C: { title: 'Cuerpo entero', muscles: ['cuadriceps', 'hombros', 'dorsales', 'gluteos', 'pecho', 'abdominales', 'biceps', 'triceps', 'isquios', 'lumbares'] },
  UPPER: { title: 'Torso', muscles: ['pecho', 'dorsales', 'hombros', 'biceps', 'triceps', 'abdominales', 'trapecio', 'antebrazos'] },
  LOWER: { title: 'Pierna', muscles: ['cuadriceps', 'isquios', 'gluteos', 'gemelos', 'abdominales', 'lumbares', 'aductores'] },
  PUSH: { title: 'Empuje', muscles: ['pecho', 'hombros', 'triceps', 'abdominales'] },
  PULL: { title: 'Tirón', muscles: ['dorsales', 'biceps', 'trapecio', 'lumbares', 'antebrazos'] },
};
const SPLITS: Record<number, DayKind[]> = {
  1: ['FULL_A'], 2: ['FULL_A', 'FULL_B'], 3: ['FULL_A', 'FULL_B', 'FULL_C'],
  4: ['UPPER', 'LOWER', 'UPPER', 'LOWER'],
  5: ['PUSH', 'PULL', 'LOWER', 'UPPER', 'LOWER'],
  6: ['PUSH', 'PULL', 'LOWER', 'PUSH', 'PULL', 'LOWER'],
  7: ['PUSH', 'PULL', 'LOWER', 'PUSH', 'PULL', 'LOWER', 'FULL_A'],
};
const SPLIT_NOTE: Record<number, string> = {
  1: 'Con un día a la semana, lo mejor es trabajar el cuerpo entero en esa sesión.',
  2: 'Con dos días, cuerpo entero en cada uno: cada músculo se trabaja dos veces por semana.',
  3: 'Con tres días, cuerpo entero en cada uno, empezando cada vez por un músculo distinto.',
  4: 'Con cuatro días, torso y pierna alternos: cada zona se trabaja dos veces y descansa entre medias.',
  5: 'Con cinco días: empuje, tirón y pierna, y después torso y pierna otra vez.',
  6: 'Con seis días: empuje, tirón y pierna, dos vueltas.',
  7: 'Siete días seguidos no dejan descanso: plantéate dejar al menos uno libre.',
};
const LOWER_BODY: ReadonlySet<MuscleId> = new Set(['cuadriceps', 'isquios', 'gluteos', 'gemelos', 'aductores', 'tibial', 'lumbares']);

// ── Cuánto ───────────────────────────────────────────────────────────────────
/** Ejercicios de fuerza por sesión según el tiempo y el objetivo (el resto del tiempo, si lo hay, es cardio). */
const STRENGTH_COUNT: Record<PlanGoal, Record<PlanMinutes, number>> = {
  muscle: { 20: 3, 40: 5, 60: 7 }, fat: { 20: 2, 40: 4, 60: 5 }, health: { 20: 3, 40: 4, 60: 6 },
};
const CARDIO_MINUTES: Record<PlanGoal, Record<PlanMinutes, number>> = {
  muscle: { 20: 0, 40: 0, 60: 0 }, fat: { 20: 8, 40: 12, 60: 20 }, health: { 20: 0, 40: 10, 60: 15 },
};
const SETS: Record<PlanLevel, number> = { beginner: 2, mid: 3, advanced: 4 };
const REPS: Record<PlanGoal, number> = { muscle: 10, fat: 15, health: 12 };
/** En los isométricos (plancha) las «repeticiones» son segundos. */
const HOLD_SECONDS: Record<PlanLevel, number> = { beginner: 20, mid: 30, advanced: 45 };

/** Series × repeticiones que se proponen para un ejercicio de fuerza. En sesiones de 20 min, como mucho 3 series. */
export function plannedAmount(exercise: Pick<ExerciseDTO, 'secondsPerRep'>, input: { goal: PlanGoal; level: PlanLevel; minutes: PlanMinutes }): ExerciseAmount {
  const sets = Math.min(SETS[input.level], input.minutes === 20 ? 3 : 4);
  return { minutes: null, sets, reps: exercise.secondsPerRep === 1 ? HOLD_SECONDS[input.level] : REPS[input.goal], weightKg: null };
}

// ── Qué ejercicio ────────────────────────────────────────────────────────────
const ALLOWED: Record<PlanPlace, ReadonlySet<string>> = {
  home: new Set(['NONE']), dumbbells: new Set(['NONE', 'DUMBBELLS']), gym: new Set(['NONE', 'DUMBBELLS', 'GYM']),
};
/** El material «propio» de cada sitio pesa más que el resto de lo permitido (en el gimnasio, máquinas antes que suelo). */
const PREFERRED: Record<PlanPlace, string> = { home: 'NONE', dumbbells: 'DUMBBELLS', gym: 'GYM' };
const key = (name: string) => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
/** Básicos de toda la vida: a igualdad, van delante de las variantes raras. Por nombre del catálogo (hay test). */
export const STAPLES = [
  'Flexiones', 'Sentadillas', 'Zancadas', 'Plancha', 'Abdominales', 'Puente de glúteo', 'Elevaciones de gemelos', 'Superman', 'Fondos en banco',
  'Remo invertido bajo una mesa', 'Press de hombros con mancuernas', 'Remo con mancuerna', 'Curl de bíceps con mancuernas', 'Press de pecho con mancuernas',
  'Sentadilla goblet', 'Peso muerto rumano con mancuernas', 'Extensión de tríceps con mancuerna', 'Elevaciones de gemelos con mancuernas',
  'Press de banca', 'Sentadilla con barra', 'Jalón al pecho', 'Curl femoral', 'Press militar con barra', 'Hip thrust', 'Curl de bíceps con barra',
  'Extensión de tríceps en polea', 'Elevaciones de gemelos en máquina', 'Extensión lumbar en banco',
];
/** Exigentes: quien empieza no los recibe de entrada. */
export const HARD = ['Dominadas', 'Dominadas con las palmas hacia ti', 'Curl nórdico', 'Fondos', 'Flexiones en pica', 'Plancha Copenhague', 'Rueda abdominal', 'Sentadilla búlgara', 'Sentadilla sissy', 'Burpees'];
const STAPLE_KEYS = new Set(STAPLES.map(key));
const HARD_KEYS = new Set(HARD.map(key));

/**
 * Ejercicios de fuerza del catálogo para un músculo, del más al menos adecuado: lo que la persona ya hace (8), el
 * material propio del sitio (5), que ese músculo sea el que más trabaja (3), que sea un básico (2) y que tenga
 * animación (1). A igualdad, por nombre. El que más trabaja sale de `focus` (el orden del catálogo): `primaryMuscles`
 * viene reordenado y no lo dice. A quien empieza no se le ofrecen los exigentes (`HARD`), salvo que ya los haga.
 */
export function rankForPlan(catalog: readonly ExerciseDTO[], muscle: MuscleId, input: { place: PlanPlace; level: PlanLevel }, usual: ReadonlySet<string>): ExerciseDTO[] {
  const score = (e: ExerciseDTO) => (usual.has(e.id) ? 8 : 0) + (e.equipment === PREFERRED[input.place] ? 5 : 0) + (e.focus[0]?.muscle === muscle ? 3 : 0)
    + (STAPLE_KEYS.has(key(e.name)) ? 2 : 0) + (e.animation ? 1 : 0);
  return catalog
    .filter((e) => input.level !== 'beginner' || usual.has(e.id) || !HARD_KEYS.has(key(e.name)))
    .filter((e) => e.kind === 'STRENGTH' && !e.stretch && !e.warmup && e.source === 'CATALOG' && ALLOWED[input.place].has(e.equipment) && e.primaryMuscles.includes(muscle))
    .sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name, 'es'));
}

const CARDIO_NAMES: Record<PlanPlace, string[]> = {
  home: ['Caminar rápido', 'Correr suave', 'HIIT'], dumbbells: ['Caminar rápido', 'Correr suave', 'HIIT'],
  gym: ['Elíptica', 'Bicicleta estática', 'Remo en máquina', 'Caminar rápido'],
};
/** Cardio para rematar la sesión: primero el que la persona ya hace; después, los habituales del sitio. */
function cardioOptions(catalog: readonly ExerciseDTO[], place: PlanPlace, usual: ReadonlySet<string>): ExerciseDTO[] {
  const cardio = catalog.filter((e) => e.kind === 'CARDIO' && !e.stretch);
  const names = CARDIO_NAMES[place].map(key);
  const mine = cardio.filter((e) => usual.has(e.id));
  const typical = names.map((n) => cardio.find((e) => key(e.name) === n)).filter((e): e is ExerciseDTO => !!e);
  return [...new Map([...mine, ...typical].map((e) => [e.id, e])).values()];
}

/** Entre cuántos de los mejores de un músculo se busca variedad de un día a otro. */
const VARIETY_POOL = 4;
const GOAL_NAME: Record<PlanGoal, string> = { muscle: 'Fuerza', fat: 'Quemar grasa', health: 'En forma' };
const list = (names: string[]) => (names.length <= 1 ? names[0] ?? '' : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`);
const WEEKDAY = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

/** La semana propuesta para unas respuestas. Mismo resultado para las mismas respuestas, catálogo e historial. */
export function planRoutine(raw: RoutinePlanInput, catalog: readonly ExerciseDTO[], ctx: PlannerContext): RoutinePlanDTO {
  const input = RoutinePlanInputSchema.parse(raw);
  const weekdays = [...input.weekdays].sort((a, b) => a - b);
  const kinds = SPLITS[weekdays.length]!;
  const count = STRENGTH_COUNT[input.goal][input.minutes];
  const cardioMinutes = CARDIO_MINUTES[input.goal][input.minutes];
  const cardio = cardioMinutes ? cardioOptions(catalog, input.place, ctx.usual) : [];
  const ranked = new Map<MuscleId, ExerciseDTO[]>();
  const rankOf = (m: MuscleId) => ranked.get(m) ?? ranked.set(m, rankForPlan(catalog, m, input, ctx.usual)).get(m)!;
  const planned = (exercise: ExerciseDTO): PlannedExerciseDTO => ({ exercise, ...plannedAmount(exercise, input) });
  const usedInWeek = new Set<string>();

  const days: RoutinePlanDayDTO[] = weekdays.map((weekday, idx) => {
    const kind = kinds[idx]!;
    const template = DAY_KINDS[kind].muscles;
    const full = kind.startsWith('FULL');
    // Los músculos a reforzar van delante en los días que les corresponden (cuerpo entero, o su zona).
    const mine = input.focus.filter((m) => template.includes(m) || full || (kind === 'UPPER' && !LOWER_BODY.has(m)) || (kind === 'LOWER' && LOWER_BODY.has(m)));
    const order = [...new Set([...mine, ...template])];
    const inDay = new Set<string>();
    const picks: { muscle: MuscleId; exercise: ExerciseDTO }[] = [];
    // Hasta tres vueltas: en cada una, un ejercicio nuevo por músculo. Para variar, entre los cuatro mejores se prefiere
    // uno que no haya salido ya esta semana; agotados esos, se repite el mejor antes que bajar a variantes raras.
    for (let pass = 0; pass < 3 && picks.length < count; pass++) {
      for (const muscle of order) {
        if (picks.length >= count) break;
        const free = rankOf(muscle).filter((e) => !inDay.has(e.id));
        const exercise = free.slice(0, VARIETY_POOL).find((e) => !usedInWeek.has(e.id)) ?? free[0];
        if (!exercise) continue;
        inDay.add(exercise.id);
        usedInWeek.add(exercise.id);
        picks.push({ muscle, exercise });
      }
    }
    const items = picks.map(({ muscle, exercise }) => {
      const item = planned(exercise);
      return { ...item, kcal: entryKcal(exercise, item, ctx.bodyKg), alternatives: rankOf(muscle).filter((e) => !inDay.has(e.id)).slice(0, 3).map(planned) };
    });
    if (cardio[0]) {
      const amount: ExerciseAmount = { minutes: cardioMinutes, sets: null, reps: null, weightKg: null };
      items.push({ exercise: cardio[0], ...amount, kcal: entryKcal(cardio[0], amount, ctx.bodyKg), alternatives: cardio.slice(1, 4).map((exercise) => ({ exercise, ...amount })) });
    }
    const loads = muscleLoads(items.map((i) => ({ ...i.exercise, minutes: i.minutes, sets: i.sets })), 'day');
    return { weekday, title: DAY_KINDS[kind].title, kcal: r1(items.reduce((s, i) => s + i.kcal, 0)), levels: levelsOf(loads), items };
  }).filter((d) => d.items.length > 0);

  const all = days.flatMap((d) => d.items);
  const muscles = muscleLoads(all.map((i) => ({ ...i.exercise, minutes: i.minutes, sets: i.sets })), 'week');

  const notes = [SPLIT_NOTE[weekdays.length]!];
  const backToBack = weekdays.length <= 3 && weekdays.find((d, i) => weekdays[i + 1] === d + 1 || (d === 7 && weekdays[0] === 1 && weekdays.length > 1));
  if (backToBack) notes.push(`El ${WEEKDAY[backToBack]} y el ${WEEKDAY[backToBack === 7 ? 1 : backToBack + 1]} van seguidos y los dos trabajan todo el cuerpo: si puedes, deja un día entre medias.`);
  if (input.focus.length) notes.push(`Prioridad a ${list(input.focus.map((m) => MUSCLE_LABEL[m].toLowerCase()))}: va al principio de sus días, cuando estás más fresco.`);
  if (input.level === 'beginner') notes.push('Empiezas con 2 series por ejercicio. Cuando te resulten fáciles, sube a 3 retocando la rutina.');
  if (cardioMinutes && cardio[0]) notes.push(`Cada sesión acaba con ${cardioMinutes} min de ${cardio[0].name.toLowerCase()}. Puedes cambiarlo por el cardio que prefieras.`);
  const short = muscles.filter((m) => !OPTIONAL_MUSCLES.has(m.muscle) && m.sets < LOAD_LEVELS.week.mid).sort((a, b) => a.sets - b.sets).slice(0, 3);
  if (days.length) {
    notes.push(short.length
      ? `Lo que menos trabaja este plan: ${list(short.map((m) => m.label.toLowerCase()))}. Si te importa, márcalo como prioridad o añade un ejercicio al retocar.`
      : 'Todos los grupos grandes reciben trabajo suficiente a lo largo de la semana.');
  }
  if (days.length < weekdays.length || days.some((d) => d.items.filter((i) => i.exercise.kind === 'STRENGTH').length < count)) {
    notes.push('Con ese material no hay ejercicios para llenar todas las sesiones: puedes añadir más a mano.');
  }

  return {
    name: `${GOAL_NAME[input.goal]} · ${weekdays.length} ${weekdays.length === 1 ? 'día' : 'días'}`,
    days,
    week: {
      sessions: days.length, kcal: r1(all.reduce((s, i) => s + i.kcal, 0)), cardioMinutes: r1(all.reduce((s, i) => s + (i.exercise.kind === 'CARDIO' ? i.minutes ?? 0 : 0), 0)),
      muscles, levels: levelsOf(muscles), setsReference: WEEKLY_SETS_REFERENCE,
    },
    notes,
  };
}
