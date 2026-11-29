// Cálculo de ejercicio PURO (sin base de datos ni LLM): kcal por fórmula fija, músculos trabajados, reparto semanal
// por grupo muscular y objetivo del día ajustado. Todo número de ejercicio que ve el usuario sale de aquí.
import { MUSCLE_LABEL, MUSCLE_PART_IDS, MUSCLE_PART_LABEL, MUSCLES, muscleOfPart, partsOf, type LoadPeriod, type Macros, type MuscleId, type MuscleLevels, type MuscleLoadDTO, type MusclePartId, type MusclePartLoadDTO, type WeeklyExerciseDTO, type ExerciseFocusDTO, type MuscleLevel, type PartShareDTO } from '@nutrition/shared';

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Peso que se supone cuando el usuario no ha anotado ninguno (y se avisa con `weightAssumed`). */
export const DEFAULT_BODY_WEIGHT_KG = 70;
export const DEFAULT_SECONDS_PER_REP = 3;
/** Descanso entre series y su intensidad (estar de pie, moverse un poco). */
export const REST_SECONDS_BETWEEN_SETS = 60;
export const REST_MET = 2;
/** Un MET estimado por el modelo se acota a este rango (1,5 = casi reposo; 16 = correr a 16 km/h). */
export const MET_MIN = 1.5;
export const MET_MAX = 16;
/**
 * Parte de las kcal de ejercicio que sube el objetivo de kcal del día. La MITAD y no todo: las estimaciones de gasto
 * (MET, relojes, máquinas) tienden a pasarse, y devolverse el 100 % se come el déficit de quien quiere perder.
 */
export const EXERCISE_GOAL_SHARE = 0.5;
/** Zona orientativa de series semanales por grupo muscular. */
export const WEEKLY_SETS_REFERENCE = { min: 10, max: 20 };
/**
 * Músculos que no compiten por «lo menos trabajado»: casi nadie los entrena aparte y saldrían siempre. Se pueden
 * trabajar y pintan como los demás; solo no se señalan como carencia.
 */
export const OPTIONAL_MUSCLES: ReadonlySet<MuscleId> = new Set<MuscleId>(['cuello', 'aductores', 'tibial']);
/** Una serie cuenta entera para el músculo principal y media para el de apoyo. */
const SECONDARY_SET_WEIGHT = 0.5;

/**
 * Solo para el COLOR del mapa muscular: 10 minutos de cardio pintan como una serie. No toca las series que se
 * enseñan en cifras (el cardio sigue aparte, en minutos).
 */
export const CARDIO_MINUTES_PER_SET = 10;
/** Umbrales de «esfuerzo» (series + cardio/10) para los niveles 2 y 3 del mapa. La semana se mide con su zona (10 = mínimo). */
export const LOAD_LEVELS = { day: { mid: 3, high: 6 }, week: { mid: WEEKLY_SETS_REFERENCE.min / 2, high: WEEKLY_SETS_REFERENCE.min } };

export const clampMet = (met: number) => Math.min(MET_MAX, Math.max(MET_MIN, met));

/**
 * kcal NETAS por tiempo: lo que se gasta POR ENCIMA del reposo, (MET − 1) × kg × horas. En neto para poder sumarlo
 * al gasto base (que ya incluye el reposo de esas horas) sin contarlo dos veces.
 */
export function timeKcal(met: number, bodyKg: number, minutes: number): number {
  return Math.max(0, met - 1) * bodyKg * (minutes / 60);
}

/**
 * kcal netas de series × repeticiones: el tiempo activo (series × reps × segundos por rep) a la intensidad del
 * ejercicio, más los descansos entre series ((series − 1) × 60 s) a MET 2. La carga levantada no entra.
 */
export function setsKcal(met: number, bodyKg: number, sets: number, reps: number, secondsPerRep = DEFAULT_SECONDS_PER_REP): number {
  const activeHours = (sets * reps * secondsPerRep) / 3600;
  const restHours = (Math.max(0, sets - 1) * REST_SECONDS_BETWEEN_SETS) / 3600;
  return Math.max(0, met - 1) * bodyKg * activeHours + (REST_MET - 1) * bodyKg * restHours;
}

/** kcal netas de una entrada, redondeadas a 1 decimal: por minutos si los trae; si no, por series × repeticiones. */
export function entryKcal(
  exercise: { met: number; secondsPerRep: number },
  amount: { minutes?: number | null; sets?: number | null; reps?: number | null },
  bodyKg: number,
): number {
  if (amount.minutes != null) return r1(timeKcal(exercise.met, bodyKg, amount.minutes));
  if (amount.sets != null && amount.reps != null) return r1(setsKcal(exercise.met, bodyKg, amount.sets, amount.reps, exercise.secondsPerRep));
  throw new RangeError('Indica minutos, o bien series y repeticiones');
}

/** Topes de duración equivalente: ningún ejercicio dura más de 8 h ni una sesión más de 12 h. */
export const MAX_ENTRY_HOURS = 8;
export const MAX_SESSION_HOURS = 12;
const hoursText = (seconds: number) => `${(Math.round(seconds / 360) / 10).toLocaleString('es-ES')} h`;

/** Duración equivalente de una entrada, en segundos: sus minutos, o series × reps × segundos por rep + descansos. */
export function entrySeconds(exercise: { secondsPerRep: number }, amount: { minutes?: number | null; sets?: number | null; reps?: number | null }): number {
  if (amount.minutes != null) return amount.minutes * 60;
  if (amount.sets != null && amount.reps != null) return amount.sets * amount.reps * exercise.secondsPerRep + Math.max(0, amount.sets - 1) * REST_SECONDS_BETWEEN_SETS;
  return 0;
}

/** Rechaza (RangeError → 400) una entrada que equivalga a más de 8 h. Devuelve sus segundos, para sumar la sesión. */
export function assertEntryDuration(exercise: { name: string; secondsPerRep: number }, amount: { minutes?: number | null; sets?: number | null; reps?: number | null }): number {
  const seconds = entrySeconds(exercise, amount);
  if (seconds > MAX_ENTRY_HOURS * 3600) {
    const what = amount.minutes != null ? `${amount.minutes} minutos` : `${amount.sets} series × ${amount.reps} repeticiones`;
    throw new RangeError(`«${exercise.name}»: ${what} equivalen a ${hoursText(seconds)} seguidas; como mucho ${MAX_ENTRY_HOURS} h por ejercicio. Revisa la cantidad.`);
  }
  return seconds;
}

/** Rechaza (RangeError → 400) una sesión cuyos ejercicios sumen más de 12 h. */
export function assertSessionDuration(totalSeconds: number): void {
  if (totalSeconds > MAX_SESSION_HOURS * 3600) throw new RangeError(`La sesión sumaría ${hoursText(totalSeconds)} de ejercicio; como mucho ${MAX_SESSION_HOURS} h por sesión. Repártela en varias o revisa las cantidades.`);
}

/** Solo los ids de la lista cerrada, sin repetir y en el orden de MUSCLES. */
export function cleanMuscles(list: readonly string[]): MuscleId[] {
  const set = new Set(list);
  return MUSCLES.filter((m) => set.has(m));
}

/** Solo las partes de la lista cerrada, sin repetir y en su orden. */
export function cleanParts(list: readonly string[]): MusclePartId[] {
  const set = new Set(list);
  return MUSCLE_PART_IDS.filter((p) => set.has(p));
}

/** Músculos trabajados por un conjunto de ejercicios. Un músculo que es principal en alguno no se repite como apoyo. Los estiramientos no cuentan. */
export function musclesWorked(all: { primaryMuscles: readonly string[]; secondaryMuscles: readonly string[]; stretch?: boolean }[]): { primaryMuscles: MuscleId[]; secondaryMuscles: MuscleId[] } {
  const exercises = all.filter((e) => !e.stretch);
  const primary = cleanMuscles(exercises.flatMap((e) => e.primaryMuscles));
  const secondary = cleanMuscles(exercises.flatMap((e) => e.secondaryMuscles)).filter((m) => !primary.includes(m));
  return { primaryMuscles: primary, secondaryMuscles: secondary };
}

export interface EntryForSummary {
  kind: 'CARDIO' | 'STRENGTH';
  primaryMuscles: readonly string[];
  secondaryMuscles: readonly string[];
  minutes: number | null;
  sets: number | null;
  kcal: number;
  /** Estiramiento: sus kcal cuentan, su carga no. */
  stretch?: boolean;
  /** Partes concretas que trabaja (`MUSCLE_PARTS`). */
  parts?: readonly string[];
}

/**
 * Carga por músculo de un conjunto de entradas (todos, en el orden de MUSCLES): series (1 por serie al principal y
 * 0,5 al de apoyo), minutos de cardio (enteros al principal, la mitad al de apoyo) y un nivel 0-3 para el mapa.
 * Los estiramientos se saltan: no son carga.
 */
export function muscleLoads(entries: Pick<EntryForSummary, 'primaryMuscles' | 'secondaryMuscles' | 'minutes' | 'sets' | 'stretch'>[], scope: 'day' | 'week', weeks = 1): MuscleLoadDTO[] {
  const sets = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<MuscleId, number>;
  const cardio = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<MuscleId, number>;
  for (const e of entries) {
    if (e.stretch) continue;
    const primary = cleanMuscles(e.primaryMuscles);
    const secondary = cleanMuscles(e.secondaryMuscles).filter((m) => !primary.includes(m));
    const target = e.sets != null ? sets : e.minutes != null ? cardio : null;
    const amount = e.sets ?? e.minutes ?? 0;
    if (!target) continue;
    for (const m of primary) target[m] += amount;
    for (const m of secondary) target[m] += amount * SECONDARY_SET_WEIGHT;
  }
  // En periodos de más de una semana los umbrales crecen con ella: 10 series en un mes no es «muy trabajado».
  const factor = scope === 'week' ? Math.max(1, weeks) : 1;
  const mid = LOAD_LEVELS[scope].mid * factor;
  const high = LOAD_LEVELS[scope].high * factor;
  return MUSCLES.map((m) => {
    const effort = sets[m] + cardio[m] / CARDIO_MINUTES_PER_SET;
    return { muscle: m, label: MUSCLE_LABEL[m], sets: r1(sets[m]), cardioMinutes: r1(cardio[m]), level: effort <= 0 ? 0 : effort < mid ? 1 : effort < high ? 2 : 3 };
  });
}

/**
 * Series por PARTE de un músculo: cada serie de un ejercicio que nombra esa parte cuenta 1 si el músculo es principal
 * en él y 0,5 si es de apoyo (lo mismo que para el músculo). Un ejercicio que no nombra parte no suma a ninguna: por eso
 * las partes pueden sumar menos que el músculo. Nivel con los umbrales de la semana. Sin cardio ni estiramientos.
 */
// Ojo: las partes NO suman lo del músculo. Un ejercicio sin partes solo cuenta para el total, y uno que nombra dos
// partes cuenta entero para cada una (4 series de puente a una pierna: glúteos 4, centro 4 y lateral 4).
export function partLoads(entries: Pick<EntryForSummary, 'primaryMuscles' | 'secondaryMuscles' | 'sets' | 'stretch' | 'parts'>[], muscle: MuscleId): MusclePartLoadDTO[] {
  const sets = new Map<MusclePartId, number>(partsOf(muscle).map((p) => [p, 0]));
  for (const e of entries) {
    if (e.stretch || e.sets == null) continue;
    const weight = e.primaryMuscles.includes(muscle) ? 1 : e.secondaryMuscles.includes(muscle) ? SECONDARY_SET_WEIGHT : 0;
    if (!weight) continue;
    for (const p of cleanParts(e.parts ?? [])) if (muscleOfPart(p) === muscle) sets.set(p, sets.get(p)! + e.sets * weight);
  }
  const { mid, high } = LOAD_LEVELS.week;
  return [...sets].map(([part, n]) => ({ part, label: MUSCLE_PART_LABEL[part], sets: r1(n), level: n <= 0 ? 0 : n < mid ? 1 : n < high ? 2 : 3 }));
}

/** Nivel por id de músculo (todos): el contrato que pinta el cuerpo en la web. */
export const levelsOf = (muscles: readonly MuscleLoadDTO[]): MuscleLevels => Object.fromEntries(muscles.map((m) => [m.muscle, m.level]));

/**
 * Reparto de un periodo por grupo muscular: 1 por serie al músculo principal y 0,5 al de apoyo. El cardio va aparte,
 * en minutos. El menos trabajado es el de menos series (a igualdad, el primero de MUSCLES; el cuello no compite,
 * `OPTIONAL_MUSCLES`); sin series, no hay.
 */
export function weeklySummary(
  entries: EntryForSummary[], sessions: number, from: string, to: string,
  opts: { period?: LoadPeriod; previous?: EntryForSummary[]; previousFrom?: string; previousTo?: string } = {},
): WeeklyExerciseDTO {
  const span = daysBetween(from, to);
  const days = Number.isFinite(span) && span > 0 ? span : 7; // fechas que no lo son: se trata como una semana
  const weeks = periodWeeks(days);
  let cardioMinutes = 0;
  let kcal = 0;
  for (const e of entries) {
    kcal += e.kcal;
    if (e.kind === 'CARDIO' && e.minutes != null && !e.stretch) cardioMinutes += e.minutes; // estirar no es cardio
  }
  const muscles = muscleLoads(entries, 'week', weeks);
  const previousSets = Object.fromEntries(muscleLoads(opts.previous ?? [], 'week', weeks).map((m) => [m.muscle, m.sets]));
  const anySets = muscles.some((m) => m.sets > 0);
  const leastWorked = anySets ? muscles.filter((m) => !OPTIONAL_MUSCLES.has(m.muscle)).reduce((least, m) => (m.sets < least.sets ? m : least)).muscle : null;
  return {
    from, to, period: opts.period ?? '7d', days, sessions, kcal: r1(kcal), cardioMinutes: r1(cardioMinutes), muscles, levels: levelsOf(muscles), leastWorked,
    setsReference: setsReferenceFor(days), previousSets, previousFrom: opts.previousFrom ?? from, previousTo: opts.previousTo ?? from,
  };
}

/**
 * Ejercicios que trabajan un músculo como PRINCIPAL, del más al menos interesante para esa persona. Por orden de peso:
 * ya lo ha hecho (`usual`: ids de sus recientes, 8) · se hace con material que usa (`equipment`; sin historial, peso
 * corporal, 5: pesa más que la animación, para que sin historial no se cuele el gimnasio) · es ESPECÍFICO de ese músculo (es su único principal, 4: un puente de glúteo antes que una
 * sentadilla, que es ante todo de cuádriceps) · tiene animación (1, solo desempata). A igualdad, por nombre.
 * Regla fija: no interviene ningún modelo.
 */
export function rankForMuscle<E extends { id: string; name: string; primaryMuscles: readonly string[]; equipment: string; animation: unknown }>(
  catalog: readonly E[], muscle: MuscleId, usual: ReadonlySet<string>, equipment: ReadonlySet<string>,
): E[] {
  const fits = equipment.size ? equipment : new Set(['NONE']);
  const score = (e: E) => (usual.has(e.id) ? 8 : 0) + (fits.has(e.equipment) ? 5 : 0) + (e.primaryMuscles.length === 1 ? 4 : 0) + (e.animation ? 1 : 0);
  return catalog.filter((e) => e.primaryMuscles.includes(muscle)).sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name, 'es'));
}

// ── Cuánto trabaja cada músculo en un ejercicio ──────────────────────────────
// El catálogo guarda los músculos de cada ejercicio POR ORDEN de importancia (primero el que más trabaja), y eso es lo
// que se usa: el primer principal es el 100 %, los siguientes principales algo menos y los de apoyo, de la mitad hacia
// abajo. Es un reparto orientativo y fijo (regla, no modelo) para pintar y comparar; la carga (series) no cambia.
const PRIMARY_SHARE = [1, 0.85, 0.7];
const SECONDARY_SHARE = [0.5, 0.4, 0.3, 0.25];
/** Reparto de un músculo entre sus partes cuando el ejercicio no dice nada (un gesto «normal» de ese músculo). */
export const DEFAULT_PART_SHARE: Record<MusclePartId, number> = {
  'pecho.superior': 0.25, 'pecho.medio': 0.5, 'pecho.inferior': 0.25,
  'hombros.anterior': 0.5, 'hombros.lateral': 0.3, 'hombros.posterior': 0.2,
  'gluteos.mayor': 0.7, 'gluteos.medio': 0.2, 'gluteos.menor': 0.1,
  'cuello.delante': 0.34, 'cuello.lados': 0.33, 'cuello.detras': 0.33,
  'abdominales.superior': 0.35, 'abdominales.inferior': 0.3, 'abdominales.oblicuos': 0.2, 'abdominales.profundo': 0.15,
  'trapecio.superior': 0.4, 'trapecio.medio': 0.35, 'trapecio.inferior': 0.25,
  'cuadriceps.lateral': 0.4, 'cuadriceps.recto': 0.25, 'cuadriceps.interno': 0.35,
};
/** Lo que se llevan las partes que el ejercicio NOMBRA (por orden); el resto se reparte entre las demás como en el reparto normal. */
const NAMED_SHARE: Record<number, number[]> = { 1: [0.65], 2: [0.5, 0.35], 3: [0.45, 0.3, 0.25] };

export const focusLevel = (share: number): 1 | 2 | 3 => (share >= 0.8 ? 3 : share >= 0.45 ? 2 : 1);

/** Tanto por ciento de cada parte de un músculo en un ejercicio (enteros que suman 100), de mayor a menor. Vacío si el músculo no se divide. */
export function partSplit(muscle: MuscleId, parts: readonly string[], isolated = false): PartShareDTO[] {
  const all = partsOf(muscle);
  if (!all.length) return [];
  const named = [...new Set(parts)].filter((p): p is MusclePartId => (all as readonly string[]).includes(p));
  const raw = new Map<MusclePartId, number>();
  if (!named.length) for (const p of all) raw.set(p, DEFAULT_PART_SHARE[p]);
  else {
    let given = named.length === all.length ? (all.length === 2 ? [0.6, 0.4] : NAMED_SHARE[3]!) : NAMED_SHARE[named.length]!;
    // Una sola parte nombrada: 65 % (80 % si el ejercicio la aísla) y nunca menos que su reparto normal más un margen
    // (nombrar el centro del glúteo no puede darle menos que no nombrar nada).
    if (named.length === 1) given = [Math.max(isolated ? 0.8 : given[0]!, Math.min(0.9, DEFAULT_PART_SHARE[named[0]!] + 0.12))];
    named.forEach((p, i) => raw.set(p, given[i]!));
    const rest = all.filter((p) => !named.includes(p));
    const left = 1 - given.reduce((s, x) => s + x, 0);
    const base = rest.reduce((s, p) => s + DEFAULT_PART_SHARE[p], 0);
    for (const p of rest) raw.set(p, (left * DEFAULT_PART_SHARE[p]) / base);
  }
  // Enteros que suman 100: cada parte se queda con su parte entera y los puntos que sobran van a las de mayor resto.
  const exact = all.map((p) => ({ part: p, value: raw.get(p)! * 100 })).sort((a, b) => b.value - a.value);
  let left = 100 - exact.reduce((s, x) => s + Math.floor(x.value + 1e-9), 0);
  const bonus = new Set([...exact].sort((a, b) => (b.value % 1) - (a.value % 1)).slice(0, left).map((x) => x.part));
  return exact.map((x) => ({ part: x.part, label: MUSCLE_PART_LABEL[x.part], share: Math.floor(x.value + 1e-9) + (bonus.has(x.part) ? 1 : 0) }));
}

/**
 * Qué trabaja un ejercicio y cuánto: recibe los músculos TAL CUAL están guardados (su orden es la importancia) y las
 * partes que nombra. Devuelve, del que más al que menos, el esfuerzo relativo de cada músculo y su reparto por partes.
 */
export function exerciseFocus(primary: readonly string[], secondary: readonly string[], parts: readonly string[]): ExerciseFocusDTO[] {
  const valid = (list: readonly string[]) => [...new Set(list)].filter((m): m is MuscleId => (MUSCLES as readonly string[]).includes(m));
  const main = valid(primary);
  const support = valid(secondary).filter((m) => !main.includes(m));
  // Aislamiento: un solo músculo principal y como mucho uno de apoyo (elevaciones laterales, abducciones, cuello). Solo cuenta para las partes de ese principal.
  const isolated = main.length === 1 && support.length <= 1;
  const item = (muscle: MuscleId, share: number): ExerciseFocusDTO =>
    ({ muscle, label: MUSCLE_LABEL[muscle], share: Math.round(share * 100), level: focusLevel(share), parts: partSplit(muscle, parts, isolated && muscle === main[0]) });
  const list = [
    ...main.map((m, i) => item(m, PRIMARY_SHARE[Math.min(i, PRIMARY_SHARE.length - 1)]!)),
    ...support.map((m, i) => item(m, SECONDARY_SHARE[Math.min(i, SECONDARY_SHARE.length - 1)]!)),
  ];
  // Sin ningún principal (yoga, pilates) el que más trabaja también es el 100 % de la barra; el nivel sigue diciendo que es suave.
  const top = list[0]?.share ?? 100;
  return top === 100 ? list : list.map((f) => ({ ...f, share: Math.round((f.share / top) * 100) }));
}

/** Músculos válidos y sin repetir, CONSERVANDO el orden en que llegan (es su importancia). Para guardar un ejercicio estimado. */
export function orderedMuscles(list: readonly string[]): MuscleId[] {
  return [...new Set(list)].filter((m): m is MuscleId => (MUSCLES as readonly string[]).includes(m));
}

/** Nivel por músculo de lo que trabajan varios ejercicios juntos (el mayor de cada uno): para pintar «qué trabaja esto». */
export function focusLevels(exercises: readonly { focus: readonly ExerciseFocusDTO[]; stretch?: boolean }[]): MuscleLevels {
  const out: MuscleLevels = {};
  // Un estiramiento se pinta suave en lo que estira: no «trabaja mucho» nada.
  for (const e of exercises) for (const f of e.focus) out[f.muscle] = Math.max(out[f.muscle] ?? 0, e.stretch ? 1 : f.level) as MuscleLevel;
  return out;
}

/**
 * Dentro de una parte, qué ejercicios la trabajan y en qué orden: los que ya hace la persona delante, y después del
 * que más esfuerzo le dedica a esa parte al que menos (a igualdad se conserva el orden general).
 */
export function orderForPart<E extends { id: string; parts: readonly string[]; focus: readonly ExerciseFocusDTO[] }>(ranked: readonly E[], part: MusclePartId, usual: ReadonlySet<string>): string[] {
  const muscle = muscleOfPart(part);
  const effort = (e: E) => { const f = e.focus.find((x) => x.muscle === muscle); return f ? f.share * (f.parts.find((p) => p.part === part)?.share ?? 0) : 0; };
  return ranked.filter((e) => e.parts.includes(part))
    .map((e, i) => ({ e, i })).sort((a, b) => Number(usual.has(b.e.id)) - Number(usual.has(a.e.id)) || effort(b.e) - effort(a.e) || a.i - b.i).map((x) => x.e.id);
}

/**
 * Que los primeros de la lista cubran todas las partes del músculo: de cada parte (en el orden de `partOrder`, que
 * llega con la menos trabajada delante) se escoge su mejor ejercicio, y los escogidos pasan delante SIN alterar el orden
 * entre ellos ni el del resto. Así, con «todo el músculo», no salen tres ejercicios de la misma parte.
 */
export function coverParts<E extends { parts?: readonly string[] | null }>(ranked: readonly E[], partOrder: readonly string[]): E[] {
  const picked = new Set<E>();
  for (const p of partOrder) {
    if ([...picked].some((e) => e.parts?.includes(p))) continue;
    const best = ranked.find((e) => e.parts?.includes(p));
    if (best) picked.add(best);
  }
  return [...ranked.filter((e) => picked.has(e)), ...ranked.filter((e) => !picked.has(e))];
}

/**
 * Para «fortalecer» un músculo se proponen ejercicios de fuerza. El cardio solo entra si esa persona ya lo hace
 * (`usual`: su boxeo sigue saliendo en hombros) o si no hay al menos tres de fuerza.
 */
export function strengthFirst<E extends { id: string; kind: string }>(list: readonly E[], usual: ReadonlySet<string> = new Set()): E[] {
  const kept = list.filter((e) => e.kind !== 'CARDIO' || usual.has(e.id));
  return kept.filter((e) => e.kind !== 'CARDIO').length >= 3 ? kept : [...list];
}

const DAY_MS = 86400_000;
const shift = (date: string, days: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);
/** Días de `from` a `to`, los dos incluidos. */
export const daysBetween = (from: string, to: string) => Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / DAY_MS) + 1;
/** Semanas a las que equivale un periodo, nunca menos de una: una semana natural a medias se mide con la zona de la semana entera. */
export const periodWeeks = (days: number) => Math.max(1, days / 7);
/** Zona orientativa de series por músculo para un periodo de `days` días (10-20 por semana). */
export const setsReferenceFor = (days: number) => ({ min: Math.round(WEEKLY_SETS_REFERENCE.min * periodWeeks(days)), max: Math.round(WEEKLY_SETS_REFERENCE.max * periodWeeks(days)) });

/**
 * Fechas de un periodo que acaba en `end` y las del periodo anterior con el que se compara:
 * 7d y 30d = esos días hacia atrás (anterior: los mismos días justo antes) · week = del lunes a `end` (anterior: la
 * semana natural pasada entera) · month = del día 1 a `end` (anterior: el mes natural pasado entero).
 */
export function periodRange(period: LoadPeriod, end: string): { from: string; to: string; previousFrom: string; previousTo: string } {
  if (period === 'week') {
    const from = shift(end, 1 - weekdayOf(end));
    return { from, to: end, previousFrom: shift(from, -7), previousTo: shift(from, -1) };
  }
  if (period === 'month') {
    const from = `${end.slice(0, 8)}01`;
    const previousTo = shift(from, -1);
    return { from, to: end, previousFrom: `${previousTo.slice(0, 8)}01`, previousTo };
  }
  const n = period === '30d' ? 30 : 7;
  const from = shift(end, 1 - n);
  return { from, to: end, previousFrom: shift(from, -n), previousTo: shift(from, -1) };
}

/** Objetivo del día: el base con las kcal subidas en la mitad del ejercicio registrado. Los macros no cambian. */
export function adjustedGoal(goal: Macros, exerciseKcal: number): Macros {
  return { ...goal, kcal: goal.kcal + Math.round(exerciseKcal * EXERCISE_GOAL_SHARE) };
}

/** Día de la semana de una fecha AAAA-MM-DD: 1 = lunes … 7 = domingo. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
}
