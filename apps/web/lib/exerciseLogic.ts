// Lógica pura de la sección «Ejercicio»: textos de cantidades y músculos, escala de las barras de la semana, el
// borrador del editor de rutina (filas ↔ cuerpo del PUT) y lo del panel «Añadir ejercicio» (filtros del selector,
// atajos, cantidad de partida, pasos de − y +). Sin React, con tests.
// Aquí no se calcula ni una kcal: eso lo hace `services/` y la web lo pinta.
import { AMOUNT_LIMITS, MUSCLE_LABEL, MUSCLE_PART_LABEL, muscleOfPart, type ExerciseAmount, type ExerciseDTO, type LoadPeriod, type MuscleId, type MuscleLevels, type MusclePartId, type MuscleSuggestionDTO, type MuscleSuggestionReason, type PlannedExerciseDTO, type RoutineDTO, type RoutineInput, type WorkoutDTO } from '@nutrition/shared';

const es = (n: number, digits = 1) => n.toLocaleString('es-ES', { maximumFractionDigits: digits });

export const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] as const;
/** 1 = lunes … 7 = domingo. */
export const weekdayName = (weekday: number) => WEEKDAYS[weekday - 1] ?? '';

/** «60 min», «3 × 15», «3 × 45 s» (isométricos: las repeticiones son segundos) y la carga si la hay: «3 × 12 · 20 kg». */
export function amountText(a: ExerciseAmount, exercise?: Pick<ExerciseDTO, 'secondsPerRep'>): string {
  const load = a.weightKg ? ` · ${es(a.weightKg)} kg` : '';
  if (a.minutes != null) return `${es(a.minutes)} min${load}`;
  if (a.sets != null && a.reps != null) return `${a.sets} × ${a.reps}${exercise?.secondsPerRep === 1 ? ' s' : ''}${load}`;
  return '—';
}

/** «hombros, pecho y tríceps», en minúsculas, para leerlo dentro de una frase. */
export function muscleNames(ids: readonly MuscleId[]): string {
  const names = ids.map((m) => MUSCLE_LABEL[m].toLowerCase());
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`;
}

/**
 * Escala de las barras de la semana (en % del ancho): caben la franja de referencia con algo de aire y la barra
 * más larga. Devuelve dónde empieza y cuánto ocupa la franja, y una función para el ancho de cada barra.
 */
export function weekBarScale(maxSets: number, ref: { min: number; max: number }) {
  const top = Math.max(ref.max * 1.25, maxSets, 1);
  const pct = (v: number) => Math.min(100, Math.max(0, (v / top) * 100));
  return { top, bandLeft: pct(ref.min), bandWidth: pct(ref.max) - pct(ref.min), width: pct };
}

/** Título de una sesión: «Rutina de hoy» si salió de confirmar la rutina; si no, sus ejercicios. */
export function workoutTitle(w: Pick<WorkoutDTO, 'source' | 'entries'>): string {
  const names = [...new Set(w.entries.map((e) => e.exercise.name))];
  if (!names.length) return 'Sesión sin ejercicios';
  return names.join(', ');
}

export const WORKOUT_SOURCE: Record<WorkoutDTO['source'], string> = { TEXT: 'por el chat', ROUTINE: 'rutina', MANUAL: 'a mano' };

// ── Editor de rutina ─────────────────────────────────────────────────────────

/** Fila del editor: los números van como texto mientras se escriben. */
export interface RoutineRow {
  key: string;
  weekday: number;
  exercise: ExerciseDTO;
  minutes: string;
  sets: string;
  reps: string;
  weightKg: string;
  /** Solo en el borrador del asistente: otros ejercicios para ese hueco («cambiar por otro»). */
  alternatives?: PlannedExerciseDTO[];
}

const str = (n: number | null) => (n == null ? '' : String(n).replace('.', ','));

export function routineToRows(routine: RoutineDTO | null): RoutineRow[] {
  return (routine?.items ?? []).map((i) => ({
    key: i.id, weekday: i.weekday, exercise: i.exercise, minutes: str(i.minutes), sets: str(i.sets), reps: str(i.reps), weightKg: str(i.weightKg),
  }));
}

/** Fila nueva con una cantidad de partida razonable: 30 min de cardio o 3 × 12 de fuerza. */
export function newRoutineRow(weekday: number, exercise: ExerciseDTO, key: string): RoutineRow {
  return exercise.kind === 'CARDIO'
    ? { key, weekday, exercise, minutes: '30', sets: '', reps: '', weightKg: '' }
    : { key, weekday, exercise, minutes: '', sets: '3', reps: '12', weightKg: '' };
}

/** La cantidad de una fila como números (lo no escrito o no válido, null), para los controles y la vista previa. */
export function rowAmount(r: RoutineRow): ExerciseAmount {
  const n = (t: string) => { const v = Number(t.trim().replace(',', '.')); return t.trim() && Number.isFinite(v) && v > 0 ? v : null; };
  return r.exercise.kind === 'CARDIO'
    ? { minutes: n(r.minutes), sets: null, reps: null, weightKg: null }
    : { minutes: null, sets: n(r.sets), reps: n(r.reps), weightKg: n(r.weightKg) };
}

/** La fila con una cantidad nueva (la que devuelven los controles). */
export const withAmount = (r: RoutineRow, a: ExerciseAmount): RoutineRow => ({ ...r, minutes: str(a.minutes), sets: str(a.sets), reps: str(a.reps), weightKg: str(a.weightKg) });

/** Las filas de cada día, de lunes (índice 0) a domingo (6), en el orden en que están. */
export function groupByWeekday<T extends { weekday: number }>(items: readonly T[]): T[][] {
  const days: T[][] = Array.from({ length: 7 }, () => []);
  for (const item of items) days[item.weekday - 1]?.push(item);
  return days;
}

const num = (text: string): number | null => {
  const t = text.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

/**
 * Cuerpo del `PUT /api/exercise/routine` a partir de las filas, o el primer fallo en palabras del usuario.
 * La validación de verdad es la del servidor; esto evita el viaje para lo evidente.
 */
export function rowsToRoutineInput(name: string, rows: readonly RoutineRow[]): { ok: true; input: RoutineInput } | { ok: false; error: string } {
  const title = name.trim();
  if (!title) return { ok: false, error: 'Ponle un nombre a la rutina.' };
  const items: RoutineInput['items'] = [];
  for (const day of groupByWeekday(rows)) {
    for (const r of day) {
      const where = `${r.exercise.name} (${weekdayName(r.weekday).toLowerCase()})`;
      const weightKg = num(r.weightKg);
      if (weightKg !== null && !(weightKg >= 0)) return { ok: false, error: `${where}: la carga no es un número válido.` };
      if (r.exercise.kind === 'CARDIO') {
        const minutes = num(r.minutes);
        if (minutes === null || !(minutes > 0)) return { ok: false, error: `${where}: indica los minutos.` };
        items.push({ weekday: r.weekday, exerciseId: r.exercise.id, minutes, weightKg });
      } else {
        const sets = num(r.sets);
        const reps = num(r.reps);
        if (sets === null || reps === null || !Number.isInteger(sets) || !Number.isInteger(reps) || sets <= 0 || reps <= 0) {
          return { ok: false, error: `${where}: indica series y repeticiones (números enteros).` };
        }
        items.push({ weekday: r.weekday, exerciseId: r.exercise.id, sets, reps, weightKg });
      }
    }
  }
  return { ok: true, input: { name: title, items } };
}

// ── Panel «Añadir ejercicio» ─────────────────────────────────────────────────

/** Filtros rápidos del selector: dónde o con qué se hace. */
export const PLACE_FILTERS = [
  { id: 'home', label: 'En casa' },
  { id: 'dumbbells', label: 'Mancuernas' },
  { id: 'gym', label: 'Gimnasio' },
  { id: 'cardio', label: 'Cardio' },
  { id: 'stretch', label: 'Estirar' },
] as const;
export type PlaceFilter = (typeof PLACE_FILTERS)[number]['id'];

// Un estiramiento solo sale en «Estirar»: no es un ejercicio «en casa» más.
const inPlace = (e: ExerciseDTO, place: PlaceFilter) =>
  place === 'stretch' ? e.stretch : e.stretch ? false : place === 'cardio' ? e.kind === 'CARDIO' : place === 'home' ? e.equipment === 'NONE' : place === 'dumbbells' ? e.equipment === 'DUMBBELLS' : e.equipment === 'GYM';

// ── Al tocar un músculo ──────────────────────────────────────────────────────

/** Cuántas sugerencias caben en la tarjeta de debajo del cuerpo y cuántas en la ficha del músculo. */
export const FOCUS_CARD_COUNT = 3;
export const FOCUS_SHEET_COUNT = 5;

/** Etiqueta que explica por qué se sugiere un ejercicio (el motivo lo decide el servidor). */
export const REASON_LABEL: Record<MuscleSuggestionReason, string> = { usual: 'Lo sueles hacer', primary: 'Músculo principal' };

/** Dónde se hace un ejercicio, en dos palabras: «Cardio», «En casa», «Mancuernas», «Gimnasio» u «Otro material». */
export const placeLabel = (e: Pick<ExerciseDTO, 'kind' | 'equipment'> & { stretch?: boolean; warmup?: boolean }) =>
  e.warmup ? 'Calentamiento' : e.stretch ? 'Estiramiento' : e.kind === 'CARDIO' ? 'Cardio' : e.equipment === 'NONE' ? 'En casa' : e.equipment === 'DUMBBELLS' ? 'Mancuernas' : e.equipment === 'GYM' ? 'Gimnasio' : 'Otro material';

/** Las sugerencias de un músculo que se hacen en un sitio (o todas), SIN cambiar el orden que dio el servidor. */
export const suggestionsIn = (list: readonly MuscleSuggestionDTO[], place: PlaceFilter | null) => (place ? list.filter((s) => inPlace(s.exercise, place)) : [...list]);

/**
 * Las sugerencias que trabajan una PARTE del músculo (o todas si no se ha elegido), sin cambiar el orden del servidor.
 * Un estiramiento que no nombra ninguna parte de ese músculo lo estira entero: vale para cualquiera de sus partes.
 */
export function suggestionsOfPart(list: readonly MuscleSuggestionDTO[], part: MusclePartId | null, muscle: MuscleId, order?: readonly string[]): MuscleSuggestionDTO[] {
  if (!part) return [...list];
  // Con el orden que da el servidor para esa parte (lo que más la trabaja, delante), se respeta tal cual.
  if (order) return order.map((id) => list.find((s) => s.exercise.id === id)).filter((s): s is MuscleSuggestionDTO => Boolean(s));
  return list.filter((s) => s.exercise.parts.includes(part) || (s.exercise.stretch && !s.exercise.parts.some((p) => muscleOfPart(p) === muscle)));
}

/**
 * Estiramientos que se enseñan con una parte elegida: los suyos; si esa parte no tiene ninguno propio, los del músculo
 * entero (`whole`: la tarjeta lo dice), que es mejor que una lista vacía.
 */
export function stretchesOfPart(list: readonly MuscleSuggestionDTO[], part: MusclePartId | null, muscle: MuscleId): { list: MuscleSuggestionDTO[]; whole: boolean } {
  const own = suggestionsOfPart(list, part, muscle);
  return own.length || !part ? { list: own, whole: false } : { list: [...list], whole: true };
}

/** A quién se le dice «te propongo» en la etiqueta del músculo: «Lo sueles hacer» si ya lo hace; si no, «Prueba este». */
export const previewLead = (s: Pick<MuscleSuggestionDTO, 'reason'>) => (s.reason === 'usual' ? 'Lo sueles hacer' : 'Prueba este');

/**
 * Qué estiramientos son los que se ven con una parte elegida, dicho en una frase: los propios de la parte no necesitan
 * aviso; los del músculo entero y los «prestados» de otras partes, sí.
 */
export function stretchLead(shown: { list: readonly MuscleSuggestionDTO[]; whole: boolean }, part: MusclePartId, muscleName: string): string {
  const partName = MUSCLE_PART_LABEL[part].toLowerCase();
  if (shown.whole) return `No hay estiramiento solo para esta parte (${partName}): estos son de otras partes.`;
  return shown.list.some((s) => s.exercise.parts.includes(part)) ? `Estiramientos para la parte: ${partName}` : `Estiran todo: ${muscleName}, también esta parte.`;
}

/** Ejercicios de cuello que se aguantan empujando: empiezan cortos y suaves (3 × 10 s), no con los 30 s de una plancha. */
export const isNeckHold = (e: Pick<ExerciseDTO, 'kind' | 'secondsPerRep'> & Partial<Pick<ExerciseDTO, 'primaryMuscles' | 'stretch'>>) =>
  !e.stretch && e.kind !== 'CARDIO' && e.secondsPerRep === 1 && Boolean(e.primaryMuscles?.includes('cuello'));
export const NECK_PRESETS: AmountPreset[] = ([[3, 5], [3, 10], [3, 15]] as const).map(([sets, reps]) => ({ label: `${sets} × ${reps} s`, minutes: null, sets, reps }));
export const NECK_NOTE = 'Cuello: empuja suave (la mitad de tu fuerza) y sin que la cabeza se mueva. Si notas mareo, hormigueo o dolor, para.';

/** Nombre para listas ya tituladas «Estiramientos»: «Estiramiento de cuello: oreja al hombro» → «Cuello: oreja al hombro». */
export function shortName(e: Pick<ExerciseDTO, 'name' | 'stretch'>): string {
  if (!e.stretch) return e.name;
  const rest = e.name.replace(/^(estiramiento|calentamiento)\s+(de\s+la\s+|del\s+|de\s+)?/i, '');
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : e.name;
}

/**
 * Por qué interesa una sugerencia, en dos palabras: «Lo sueles hacer» manda; si no, la parte del músculo que trabaja
 * («Parte: superior»); si no nombra parte, «Músculo principal». Un estiramiento sin historial no lleva motivo.
 */
export function suggestionWhy(s: MuscleSuggestionDTO, muscle: MuscleId): string {
  if (s.reason === 'usual') return REASON_LABEL.usual;
  const parts = s.exercise.parts.filter((p) => muscleOfPart(p) === muscle).map((p) => MUSCLE_PART_LABEL[p]);
  return parts.length ? `Parte: ${parts.join(' y ').toLowerCase()}` : s.exercise.stretch ? '' : REASON_LABEL.primary;
}

/** Cuándo se trabajó un músculo por última vez. Es un dato, no un consejo: a partir de una semana se dice como ausencia. */
export function lastWorkedText(daysSince: number | null): string {
  if (daysSince === null) return 'Aún no lo has trabajado.';
  if (daysSince <= 0) return 'Lo has trabajado hoy.';
  if (daysSince === 1) return 'Última vez: ayer.';
  return daysSince >= 7 ? `Hace ${daysSince} días que no lo trabajas.` : `Última vez: hace ${daysSince} días.`;
}

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Lista del selector: por texto (sin tildes ni mayúsculas), material y músculo, todo a la vez. Con músculo, primero
 * los que lo tienen de principal; después, por nombre.
 */
export function filterExercises(catalog: readonly ExerciseDTO[], f: { query?: string; place?: PlaceFilter | null; muscle?: MuscleId | null; part?: MusclePartId | null }): ExerciseDTO[] {
  const words = normalize(f.query ?? '').split(/\s+/).filter(Boolean);
  const rank = (e: ExerciseDTO) => (f.muscle && e.primaryMuscles.includes(f.muscle) ? 0 : 1);
  // Con un músculo elegido, primero lo que más esfuerzo le dedica (y, con una parte, a esa parte). Números de la API.
  const toPart = (e: ExerciseDTO) => { const m = f.muscle ? e.focus?.find((x) => x.muscle === f.muscle) : null; return !m ? 0 : f.part ? m.share * (m.parts.find((p) => p.part === f.part)?.share ?? 0) : m.share; };
  return catalog
    .filter((e) => {
      const name = normalize(e.name);
      return words.every((w) => name.includes(w))
        && (!f.place || inPlace(e, f.place))
        && (!f.muscle || e.primaryMuscles.includes(f.muscle) || e.secondaryMuscles.includes(f.muscle))
        && (!f.part || e.parts.includes(f.part));
    })
    .sort((a, b) => rank(a) - rank(b) || toPart(b) - toPart(a) || a.name.localeCompare(b.name, 'es'));
}

/** Un ejercicio se mide en minutos (cardio), en series × segundos (isométrico) o en series × repeticiones. */
export type AmountMode = 'minutes' | 'hold' | 'reps';
export const amountMode = (e: Pick<ExerciseDTO, 'kind' | 'secondsPerRep'>): AmountMode => (e.kind === 'CARDIO' ? 'minutes' : e.secondsPerRep === 1 ? 'hold' : 'reps');

export interface AmountPreset { label: string; minutes: number | null; sets: number | null; reps: number | null }
/** Atajos de cantidad de cada modo. */
export const AMOUNT_PRESETS: Record<AmountMode, AmountPreset[]> = {
  minutes: [15, 30, 45, 60].map((minutes) => ({ label: `${minutes} min`, minutes, sets: null, reps: null })),
  reps: ([[3, 10], [3, 15], [4, 12]] as const).map(([sets, reps]) => ({ label: `${sets} × ${reps}`, minutes: null, sets, reps })),
  hold: ([[3, 30], [3, 45], [3, 60]] as const).map(([sets, reps]) => ({ label: `${sets} × ${reps} s`, minutes: null, sets, reps })),
};

/**
 * Cantidad de partida al elegir un ejercicio: lo último que hizo esa persona con él, si lo hay y encaja con su tipo;
 * si no, 30 min de cardio, 3 × 30 s en isométricos (3 × 10 s en los de cuello), 2 × 30 s en estiramientos o 3 × 12.
 */
export function defaultAmount(exercise: ExerciseDTO, last?: ExerciseAmount | null): ExerciseAmount {
  const mode = amountMode(exercise);
  if (mode === 'minutes') return { minutes: last?.minutes ?? 30, sets: null, reps: null, weightKg: null };
  if (last?.sets != null && last.reps != null) return { minutes: null, sets: last.sets, reps: last.reps, weightKg: last.weightKg ?? null };
  if (exercise.warmup) return { ...WARMUP_AMOUNT };
  if (exercise.stretch) return { ...STRETCH_AMOUNT };
  if (isNeckHold(exercise)) return { minutes: null, sets: 3, reps: 10, weightKg: null };
  return { minutes: null, sets: 3, reps: mode === 'hold' ? 30 : 12, weightKg: null };
}

/** Topes de cada campo (los mismos que valida el servidor, `AMOUNT_LIMITS`: 480 min, 30 series, 300 repeticiones) y su paso al tocar − o +. */
const LIMITS = { minutes: { min: 1, max: AMOUNT_LIMITS.minutes, step: 5 }, sets: { min: 1, max: AMOUNT_LIMITS.sets, step: 1 }, reps: { min: 1, max: AMOUNT_LIMITS.reps, step: 1 }, weightKg: { min: 0, max: 400, step: 2.5 } } as const;
export type AmountField = keyof typeof LIMITS;

/**
 * Siguiente valor al tocar − o + en el panel. Los minutos van de 5 en 5 (a múltiplos de 5), los segundos de un
 * isométrico también, y la carga de 2,5 en 2,5 kg; bajar la carga hasta 0 la quita (null).
 */
export function nudge(field: AmountField, value: number | null, dir: 1 | -1, hold = false): number | null {
  const { min, max } = LIMITS[field];
  const step = field === 'reps' && hold ? 5 : LIMITS[field].step;
  if (field === 'weightKg') {
    const next = (value ?? 0) + dir * step;
    return next <= 0 ? null : Math.min(max, next);
  }
  const current = value ?? min;
  const snapped = dir > 0 ? Math.floor(current / step) * step + step : Math.ceil(current / step) * step - step;
  return Math.min(max, Math.max(min, snapped));
}

/** Lo tecleado en un campo de cantidad → número dentro de sus topes, o null si no vale (la carga vacía es «sin carga»). */
export function parseAmount(field: AmountField, text: string): number | null {
  const n = Number(text.trim().replace(',', '.'));
  if (!text.trim() || !Number.isFinite(n)) return null;
  const { min, max } = LIMITS[field];
  const v = field === 'weightKg' || field === 'minutes' ? Math.round(n * 10) / 10 : Math.round(n);
  if (field === 'weightKg' && v <= 0) return null;
  return Math.min(max, Math.max(min, v));
}

/** Entrada para la API (`CatalogEntryInput`) a partir de un ejercicio y su cantidad. */
export function toEntryInput(exercise: Pick<ExerciseDTO, 'id'>, a: ExerciseAmount): { exerciseId: string; minutes?: number; sets?: number; reps?: number; weightKg?: number } {
  return a.minutes != null
    ? { exerciseId: exercise.id, minutes: a.minutes }
    : { exerciseId: exercise.id, sets: a.sets ?? 1, reps: a.reps ?? 1, ...(a.weightKg ? { weightKg: a.weightKg } : {}) };
}

/** Series con coma decimal solo si hace falta: 3 · 1,5. */
export const setsText = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });

/** Etiqueta de un músculo al tocarlo: «3 series hoy», «60 min de cardio esta semana», o que no se ha trabajado. */
export function loadText(load: { sets: number; cardioMinutes: number }, scope: 'day' | 'week', periodWhen?: string): string {
  const when = scope === 'day' ? 'hoy' : periodWhen ?? 'esta semana';
  const parts = [
    load.sets > 0 ? `${setsText(load.sets)} ${load.sets === 1 ? 'serie' : 'series'}` : '',
    load.cardioMinutes > 0 ? `${setsText(load.cardioMinutes)} min de cardio` : '',
  ].filter(Boolean);
  return parts.length ? `${parts.join(' y ')} ${when}` : `Sin trabajar ${when}`;
}

/** Cómo se dice cada periodo de la carga por músculo dentro de una frase. */
export const PERIOD_WHEN: Record<LoadPeriod, string> = { '7d': 'en 7 días', week: 'esta semana', '30d': 'en 30 días', month: 'este mes' };

/** Cambio de series frente al periodo anterior: «▲ 4», «▼ 2,5» o vacío si no cambia (o no había nada en ninguno). */
export function setsDelta(now: number, previous: number | undefined): { text: string; label: string } | null {
  const d = Math.round((now - (previous ?? 0)) * 10) / 10;
  if (!d) return null;
  return { text: `${d > 0 ? '▲' : '▼'} ${setsText(Math.abs(d))}`, label: `${setsText(Math.abs(d))} series ${d > 0 ? 'más' : 'menos'} que en el periodo anterior` };
}

/** Vocabulario ÚNICO de la escala de intensidad en toda la sección (figura plana, visor 3D, leyendas y lector de pantalla). */
export const LEVEL_LABEL = ['Sin trabajar', 'Ligero', 'Medio', 'Intenso'] as const;

/**
 * Qué significa cada nivel, en palabras. El nivel lo decide el backend (`LOAD_LEVELS` en `services/src/exercise.ts`:
 * día 3 / 6 y semana 5 / 10 series equivalentes; 10 min de cardio pintan como una serie); esto solo lo explica.
 */
export function levelHelp(scope: 'day' | 'week', period?: { weeks: number; when: string }): string {
  // En periodos de más de una semana los umbrales crecen con ella (lo decide el backend; aquí solo se explica).
  const k = scope === 'week' ? Math.max(1, period?.weeks ?? 1) : 1;
  const [mid, high, when] = scope === 'day' ? [3, 6, 'ese día'] : [Math.round(5 * k), Math.round(10 * k), period?.when ?? 'en 7 días'];
  return `Ligero: menos de ${mid} series ${when} en ese músculo. Medio: de ${mid} a ${high - 1}. Intenso: ${high} o más. Una serie cuenta entera para el músculo principal y media para los de apoyo; 10 min de cardio pintan como una serie.`;
}
/** Cuánto trabaja un músculo en un ejercicio, en una palabra (nivel de `ExerciseDTO.focus`). */
export const FOCUS_WORD: Record<1 | 2 | 3, string> = { 3: 'Mucho', 2: 'Bastante', 1: 'Algo' };

/**
 * Lo que un ejercicio le dedica a un músculo y, si se mira una parte, a esa parte: «Pecho: mucho» o «65 % va a esta
 * parte». Vacío si el ejercicio no trabaja ese músculo. Los números son los de la API.
 */
export function effortOf(e: Pick<ExerciseDTO, 'focus'>, muscle: MuscleId, part: MusclePartId | null = null): { share: number; level: 1 | 2 | 3; text: string } | null {
  const f = e.focus?.find((x) => x.muscle === muscle);
  if (!f) return null;
  const p = part ? f.parts.find((x) => x.part === part) : null;
  return p ? { share: Math.round((f.share * p.share) / 100), level: f.level, text: `${p.share} % a esta parte` } : { share: f.share, level: f.level, text: `Lo trabaja ${FOCUS_WORD[f.level].toLowerCase()}` };
}

/**
 * Niveles para la figura de un ejercicio suelto: lo que la API dice que trabaja cada músculo (mucho, bastante, algo).
 * Con una copia vieja del catálogo, sin ese dato: principales fuerte y de apoyo suave. Solo es cómo se pinta.
 */
export function exerciseLevels(e: Pick<ExerciseDTO, 'primaryMuscles' | 'secondaryMuscles'> & { focus?: ExerciseDTO['focus'] }): MuscleLevels {
  if (e.focus?.length) return Object.fromEntries(e.focus.map((f) => [f.muscle, f.level]));
  const out: MuscleLevels = {};
  for (const m of e.secondaryMuscles) out[m] = 1;
  for (const m of e.primaryMuscles) out[m] = 3;
  return out;
}

// ── Textos y reglas de la pestaña ────────────────────────────────────────────

/** kcal siempre en enteros («9», nunca «8,5»); lo que no llega a media kcal, «<1». Miles con punto a partir de 10.000. */
export const kcalText = (n: number) => (n > 0 && n < 0.5 ? '<1' : Math.round(n).toLocaleString('es-ES'));

const asLocalNoon = (date: string) => new Date(`${date}T12:00:00`);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400_000);
/** «viernes» de una fecha AAAA-MM-DD. */
export const weekdayWord = (date: string) => asLocalNoon(date).toLocaleDateString('es-ES', { weekday: 'long' });

/** A qué día se añade, dicho claro: «hoy, sábado 28», «ayer, viernes 27», «el martes 24». */
export function dayPhrase(date: string, today: string): string {
  const name = `${weekdayWord(date)} ${asLocalNoon(date).getDate()}`;
  const diff = dayDiff(today, date);
  return diff === 0 ? `hoy, ${name}` : diff === 1 ? `ayer, ${name}` : `el ${name}`;
}

/**
 * El «hoy» que manda en la pestaña. `/api/meta` se pide una vez y se queda viejo si la app sigue abierta al cambiar el
 * día (a las 7:00); la rutina de `/api/exercise/day` trae siempre el día en curso del servidor. Gana el más reciente:
 * así la cabecera y la rutina de «hoy» hablan del mismo día.
 */
export function effectiveToday(metaToday: string | undefined, serverToday: string | undefined): string | undefined {
  if (!metaToday || !serverToday) return metaToday ?? serverToday;
  return serverToday > metaToday ? serverToday : metaToday;
}

/**
 * De madrugada (antes de las 7:00) el día en curso sigue siendo el de ayer: la frase que lo explica, o null si no
 * hace falta. `nowMinutes` viene de `nowMinutesIn` (≥ 1440 = madrugada).
 */
export const lateNightNote = (today: string, nowMinutes: number) => (nowMinutes >= 1440 ? `Hasta las 7:00 cuenta como ${weekdayWord(today)}.` : null);

/** «Trabajas pecho y tríceps; de apoyo, hombros.» (sin la parte que no haya). */
export function workedText(primary: readonly MuscleId[], secondary: readonly MuscleId[]): string {
  if (!primary.length && !secondary.length) return '';
  if (!primary.length) return `De apoyo: ${muscleNames(secondary)}.`;
  return `Trabajas ${muscleNames(primary)}${secondary.length ? `; de apoyo, ${muscleNames(secondary)}` : ''}.`;
}

/** Tipo de una sesión para su icono: todo cardio, todo fuerza o mezcla. */
export function sessionKind(entries: readonly { exercise: Pick<ExerciseDTO, 'kind'> }[]): 'cardio' | 'strength' | 'mixed' {
  const cardio = entries.filter((e) => e.exercise.kind === 'CARDIO').length;
  return cardio === 0 ? 'strength' : cardio === entries.length ? 'cardio' : 'mixed';
}

/**
 * Cantidad corregida en la tarjeta de sesión. Una entrada de fuerza guardada en minutos (la apuntó el chat así) pasa a
 * series × repeticiones en cuanto se toca una de las dos: se quitan los minutos y lo que falte se rellena con 3 × 12
 * (3 × 30 s en isométricos), porque la API exige las dos.
 */
export function correctedAmount(exercise: Pick<ExerciseDTO, 'kind' | 'secondsPerRep'>, prev: ExerciseAmount, next: ExerciseAmount): ExerciseAmount {
  const mode = amountMode(exercise);
  if (mode === 'minutes' || (next.sets === prev.sets && next.reps === prev.reps)) return next;
  return { minutes: null, sets: next.sets ?? 3, reps: next.reps ?? (mode === 'hold' ? 30 : 12), weightKg: next.weightKg };
}

/** Cuerpo del PATCH de una entrada: minutos, o series × repeticiones con su carga. */
export const entryPatch = (a: ExerciseAmount) => (a.minutes != null ? { minutes: a.minutes } : { sets: a.sets, reps: a.reps, weightKg: a.weightKg });

/** Ejercicios que se proponen arriba del selector a quien aún no ha apuntado nada (los que existan en el catálogo, en este orden). */
export const STARTER_NAMES = ['Caminar', 'Correr suave', 'Flexiones', 'Sentadillas', 'Plancha', 'Bicicleta'] as const;
export function starterExercises(catalog: readonly ExerciseDTO[]): ExerciseDTO[] {
  const key = (s: string) => normalize(s);
  return STARTER_NAMES.flatMap((n) => { const hit = catalog.find((e) => key(e.name) === key(n)) ?? catalog.find((e) => key(e.name).startsWith(key(n))); return hit ? [hit] : []; })
    .filter((e, i, all) => all.indexOf(e) === i);
}

/** Con qué se apunta un estiramiento de un toque: 2 × 30 s. */
export const STRETCH_AMOUNT: ExerciseAmount = { minutes: null, sets: 2, reps: 30, weightKg: null };
export const STRETCH_NOTE = 'Aguanta 20-30 s sin rebotes: debe tirar, no doler. Si duele, afloja o déjalo. No cuentan como series.';

/**
 * «Estira lo de hoy»: un estiramiento del catálogo por cada músculo principal trabajado ese día, en ese orden. Se
 * prefiere el que es sobre todo de ese músculo y lo estira entero. Un músculo que ya se ha estirado ese día (`done`: los
 * ejercicios apuntados) sale de la lista.
 * Es solo una selección del catálogo: no calcula nada.
 */
export function stretchesForDay(catalog: readonly ExerciseDTO[], muscles: readonly MuscleId[], done: ReadonlySet<string> = new Set(), max = 5): { muscle: MuscleId; exercise: ExerciseDTO }[] {
  const out: { muscle: MuscleId; exercise: ExerciseDTO }[] = [];
  const used = new Set(done);
  const stretched = new Set(catalog.filter((e) => e.stretch && !e.warmup && done.has(e.id)).flatMap((e) => e.primaryMuscles));
  for (const muscle of muscles) {
    if (out.length >= max) break;
    if (stretched.has(muscle)) continue;
    const mine = catalog.filter((e) => e.stretch && !e.warmup && !used.has(e.id) && e.primaryMuscles.includes(muscle));
    const score = (e: ExerciseDTO) => (e.primaryMuscles[0] === muscle ? 0 : 2) + (e.parts.some((p) => muscleOfPart(p) === muscle) ? 1 : 0);
    const best = [...mine].sort((a, b) => score(a) - score(b))[0];
    if (!best) continue;
    used.add(best.id);
    out.push({ muscle, exercise: best });
  }
  return out;
}

/** Con qué se apunta un calentamiento de un toque: 1 × 30 s. */
export const WARMUP_AMOUNT: ExerciseAmount = { minutes: null, sets: 1, reps: 30, weightKg: null };
export const WARMUP_NOTE = 'Suave y sin dolor, unos 30 s cada uno: es para entrar en calor, no para cansarte. No cuentan como series.';

/**
 * «Antes y después» de un ejercicio de fuerza o cardio: un calentamiento y un estiramiento del catálogo para su músculo
 * principal (y, si puede ser, para la parte que más trabaja). Es una selección del catálogo: no calcula nada.
 */
export function aroundExercise(catalog: readonly ExerciseDTO[], e: Pick<ExerciseDTO, 'primaryMuscles' | 'parts' | 'stretch'>): { warmup: ExerciseDTO | null; stretch: ExerciseDTO | null } {
  const muscle = e.primaryMuscles[0];
  if (!muscle || e.stretch) return { warmup: null, stretch: null };
  const part = e.parts.find((p) => muscleOfPart(p) === muscle);
  const pick = (list: ExerciseDTO[]) => {
    const score = (x: ExerciseDTO) => (x.primaryMuscles[0] === muscle ? 0 : 4) + (part && x.parts.includes(part) ? 0 : x.parts.some((p) => muscleOfPart(p) === muscle) ? 2 : 1);
    return [...list].sort((a, b) => score(a) - score(b))[0] ?? null;
  };
  const of = (warm: boolean) => catalog.filter((x) => x.stretch && Boolean(x.warmup) === warm && x.primaryMuscles.includes(muscle));
  return { warmup: pick(of(true)), stretch: pick(of(false)) };
}

/**
 * Dónde trabaja sobre todo un ejercicio, en una frase: su músculo principal y, si ese músculo tiene partes, la que
 * más se lleva («Pecho, sobre todo la parte superior (65 %)»). Sale de `focus`, que calcula el servidor.
 */
export function mainWork(e: Pick<ExerciseDTO, 'focus'>): { muscle: MuscleId; part: MusclePartId | null; text: string } | null {
  const f = e.focus?.[0];
  if (!f) return null;
  const p = f.parts[0] ?? null;
  const strong = p && p.share >= 45 ? p : null;
  return { muscle: f.muscle, part: strong?.part ?? null, text: strong ? `${f.label}, sobre todo ${strong.part === 'abdominales.profundo' ? 'el core' : `la parte ${MUSCLE_PART_LABEL[strong.part].toLowerCase()}`} (${strong.share} %)` : f.label };
}
