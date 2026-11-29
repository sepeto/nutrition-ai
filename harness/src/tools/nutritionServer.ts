// Herramientas de los agentes: un servidor MCP en proceso llamado `nutrition`.
// Cada herramienta es una capa fina sobre un SERVICIO determinista: valida, llama y devuelve JSON compacto.
// Los agentes nunca tocan la base de datos; solo ven estas funciones (mcp__nutrition__<nombre>).
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { catalog, foods, learning, meals, portions, profile, quality, research, routines, summaries, time, training, users, usual, wellbeing, workouts } from '@nutrition/services';
import { hlog } from '../log';
import { LOAD_PERIODS, MICRO_LABEL, MICRO_UNIT, MUSCLE_LABEL, MUSCLES, SUPPLEMENTS, type Artifact, type ExerciseDTO, type MealDTO, type MealItemInput, type RoutineDTO, type WorkoutDTO } from '@nutrition/shared';

/** Contexto de UN turno. El servidor se crea por turno, así las herramientas saben para quién trabajan. */
export interface ToolContext {
  userId: string;
  /** El administrador (Joseba) es el único que puede cambiar o fusionar alimentos del catálogo común. */
  isAdmin: boolean;
  turnId: string;
  timezone: string;
  /** Ruta absoluta de cada foto del turno → clave en el almacén de imágenes. */
  photos: Map<string, string>;
  /** Artefactos que el chat pintará (tarjetas de comida, respuestas rápidas, propuestas de regla). */
  artifacts: Artifact[];
  onArtifact?: (a: Artifact) => void;
  /** Correcciones que el agente de aprendizaje ha leído en este turno (se marcan como estudiadas al acabar). */
  studiedCorrections: string[];
}

const SERVER = 'nutrition';
export const toolName = (name: string) => `mcp__${SERVER}__${name}`;

const per100 = z.object({
  kcal: z.number(), proteinG: z.number(), carbsG: z.number(), fatG: z.number(),
  fiberG: z.number().optional().describe('Fibra. Opcional: solo si la fuente o la etiqueta la da (o la conoces con seguridad). No pongas 0 por defecto.'),
  sugarsG: z.number().optional().describe('Azúcares (parte de los hidratos). Opcional.'),
  satFatG: z.number().optional().describe('Grasa saturada (parte de la grasa). Opcional.'),
  saltG: z.number().optional().describe('Sal en gramos (sodio × 2,5). Opcional.'),
  alcoholVol: z.number().min(0).max(80).optional().describe('Graduación en % vol, SOLO en bebidas con alcohol (cerveza ~5, vino ~13, licor ~30, ginebra ~40). Ponla siempre que la bebida lleve alcohol: sin ella sus kcal no cuadran con los macros y la fuente se descarta.'),
});
/** Solo lo que se sabe: los extras sin dato no viajan al agente. */
const known = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));
const itemShape = {
  food_id: z.string().optional().describe('id del catálogo devuelto por search_food. Preferido.'),
  name: z.string().optional().describe('Solo si no hay food_id: nombre del alimento nuevo.'),
  grams: z.number().describe('Gramos tal como está en el plato.'),
  confidence: z.number().min(0).max(1).optional(),
  estimated_per_100: per100.optional().describe('Solo si no hay food_id: valores estimados por 100 g.'),
};
const toItem = (i: { food_id?: string; name?: string; grams: number; confidence?: number; estimated_per_100?: z.infer<typeof per100> }): MealItemInput => ({
  foodId: i.food_id, name: i.name, grams: i.grams, confidence: i.confidence, estimatedPer100: i.estimated_per_100,
});

const hhmm = time.clock; // minutos de día nutricional → hora de reloj (1530 → 01:30)
const compactMeal = (m: MealDTO) => ({
  meal_id: m.id, name: m.name, type: m.type, date: m.localDate, time: hhmm(m.localMinutes), totals: m.totals,
  items: m.items.map((i) => ({ item_id: i.id, food: i.food.name, source: i.food.source, grams: i.grams, kcal: i.kcal })),
});

// ── Ejercicio ──
const muscle = z.enum(MUSCLES);
const exerciseShape = {
  exercise_id: z.string().optional().describe('id del catálogo devuelto por search_exercise. Preferido.'),
  name: z.string().optional().describe('Solo si no hay exercise_id: nombre del ejercicio nuevo, en español.'),
  estimate: z.object({
    kind: z.enum(['CARDIO', 'STRENGTH']).describe('CARDIO se cuenta en minutos; STRENGTH en series × repeticiones.'),
    met: z.number().describe('Intensidad en MET (1 = reposo; caminar 3,5; pesas 3,5-6; correr 8-11). El sistema la acota a 1,5-16.'),
    primary_muscles: z.array(muscle).describe('Músculos principales.'),
    secondary_muscles: z.array(muscle).optional().describe('Músculos de apoyo.'),
    seconds_per_rep: z.number().optional().describe('Solo isométricos (plancha): 1, porque las «reps» son segundos.'),
    stretch: z.boolean().optional().describe('true si es un estiramiento: se apunta en series × segundos y no cuenta como carga de fuerza.'),
  }).optional().describe('Solo si no hay exercise_id: tu estimación del ejercicio. Las calorías NO: las calcula el sistema.'),
};
const amountShape = {
  minutes: z.number().optional().describe('Duración en minutos («1 h de boxeo» = 60). No lo mezcles con sets/reps.'),
  sets: z.number().int().optional().describe('Series («3x15» = 3).'),
  reps: z.number().int().optional().describe('Repeticiones por serie («3x15» = 15). En isométricos, segundos por serie.'),
  weight_kg: z.number().optional().describe('Carga en kg, si la dice (mancuerna, barra).'),
};
type MuscleArg = (typeof MUSCLES)[number];
type ExerciseArgs = {
  exercise_id?: string; name?: string;
  estimate?: { kind: 'CARDIO' | 'STRENGTH'; met: number; primary_muscles: MuscleArg[]; secondary_muscles?: MuscleArg[]; seconds_per_rep?: number; stretch?: boolean };
  minutes?: number; sets?: number; reps?: number; weight_kg?: number;
};
const toExerciseEntry = (e: ExerciseArgs) => ({
  exerciseId: e.exercise_id, name: e.name,
  estimate: e.estimate && { kind: e.estimate.kind, met: e.estimate.met, primaryMuscles: e.estimate.primary_muscles, secondaryMuscles: e.estimate.secondary_muscles ?? [], secondsPerRep: e.estimate.seconds_per_rep, stretch: e.estimate.stretch },
  minutes: e.minutes, sets: e.sets, reps: e.reps, weightKg: e.weight_kg,
});
const compactExercise = (e: ExerciseDTO) => ({ id: e.id, name: e.name, kind: e.kind, met: e.met, primary_muscles: e.primaryMuscles, secondary_muscles: e.secondaryMuscles, equipment: e.equipment, source: e.source, ...(e.stretch ? { stretch: true } : {}) });
const amountOf = (a: { minutes: number | null; sets: number | null; reps: number | null; weightKg: number | null }) =>
  ({ ...(a.minutes != null ? { minutes: a.minutes } : { sets: a.sets, reps: a.reps }), ...(a.weightKg != null ? { weight_kg: a.weightKg } : {}) });
const compactWorkout = (w: WorkoutDTO) => ({
  workout_id: w.id, date: w.localDate, source: w.source, kcal: w.kcal, ...(w.weightAssumed ? { weight_assumed_kg: w.bodyWeightKg } : {}),
  entries: w.entries.map((e) => ({ entry_id: e.id, exercise: e.exercise.name, ...amountOf(e), kcal: e.kcal })),
});
const WEEKDAYS = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const compactRoutine = (r: RoutineDTO) => ({
  name: r.name, ends_on: r.endsOn, expired: r.expired, items: r.items.map((i) => ({ weekday: i.weekday, day: WEEKDAYS[i.weekday], exercise_id: i.exercise.id, exercise: i.exercise.name, ...amountOf(i) })),
});

export function createNutritionServer(ctx: ToolContext) {
  const ok = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] });
  /** Un error de negocio vuelve al agente como texto para que pueda rectificar, en vez de romper el turno. */
  const safe = <A>(fn: (args: A) => Promise<unknown>) => async (args: A) => {
    try {
      return ok(await fn(args));
    } catch (e) {
      return { content: [{ type: 'text' as const, text: `ERROR: ${e instanceof Error ? e.message : String(e)}` }], isError: true };
    }
  };
  const emit = (a: Artifact) => {
    ctx.artifacts.push(a);
    ctx.onArtifact?.(a);
  };
  // Ids mal copiados por el modelo (pasó en producción: una letra de menos) se reparan contra los del usuario.
  // Ids de alimentos que el agente ha visto en este turno (search_food, save_researched_food): contra ellos se
  // reparan los food_id mal copiados antes de registrar.
  const seenFoods = new Set<string>();
  const fixFood = <T extends { food_id?: string }>(i: T): T => (i.food_id ? { ...i, food_id: meals.closestId(i.food_id, [...seenFoods]) } : i);
  let idResolver: Promise<Awaited<ReturnType<typeof meals.resolveIds>>> | undefined;
  const ids = () => (idResolver ??= meals.resolveIds(ctx.userId));
  // Raciones habituales del usuario (mediana de su histórico, sin LLM): se calculan una vez por turno. Si fallan,
  // la búsqueda sigue sin ellas.
  let usualByFood: Promise<Map<string, number>> | undefined;
  const usualGrams = () => (usualByFood ??= usual.usualPortions(ctx.userId)
    .then((list) => new Map(list.map((p) => [p.foodId, p.grams])))
    .catch((e) => {
      hlog.warn({ turnId: ctx.turnId, err: e instanceof Error ? e.message : String(e) }, 'raciones habituales no disponibles');
      return new Map<string, number>();
    }));
  /** Alérgenos declarados en la etiqueta de los envasados de una comida, para contrastarlos con las restricciones de la ficha. */
  const labelAllergens = (m: MealDTO) => m.items.filter((i) => i.food.allergens.length).map((i) => ({ food: i.food.name, contains: i.food.allergens }));
  const mealChanged = async (m: MealDTO) => {
    emit({ type: 'meal', mealId: m.id });
    const day = await summaries.getDay(ctx.userId, m.localDate);
    const allergens = labelAllergens(m);
    return { meal: compactMeal(m), day: { date: day.date, totals: day.totals, goal: day.goalAdjusted }, ...(allergens.length ? { label_allergens: allergens } : {}) };
  };
  // Ejercicio: ids vistos en el turno (search_exercise) y los de las sesiones recientes, para reparar los mal copiados.
  const seenExercises = new Set<string>();
  const fixExercise = <T extends { exercise_id?: string }>(e: T): T => (e.exercise_id ? { ...e, exercise_id: meals.closestId(e.exercise_id, [...seenExercises]) } : e);
  let workoutIdsCache: ReturnType<typeof workouts.recentIds> | undefined;
  const workoutIds = () => (workoutIdsCache ??= workouts.recentIds(ctx.userId));
  const workoutChanged = async (w: WorkoutDTO) => {
    emit({ type: 'workout', workoutId: w.id });
    const day = await summaries.getDay(ctx.userId, w.localDate);
    return {
      workout: compactWorkout(w),
      day: { date: day.date, exercise_kcal: day.exercise.kcal, muscles: { primary: day.exercise.primaryMuscles, secondary: day.exercise.secondaryMuscles }, goal_kcal_today: day.goalAdjusted.kcal, energy: day.energy },
      ...(w.weightAssumed ? { note: `No hay peso anotado: las kcal se han calculado con ${w.bodyWeightKg} kg. Díselo en media frase y ofrécele anotar su peso.` } : {}),
    };
  };

  const tools = [
    // ── Catálogo ──
    tool('search_food', 'Busca alimentos en el catálogo. Devuelve id y valores por 100 g. Usa include_packaged para productos envasados de marca (Open Food Facts). Si viene usual_grams, es lo que esta persona suele comer de ese alimento: úsalo como punto de partida cuando la foto o el texto no den una cantidad clara.',
      { query: z.string().describe('Nombre del alimento en español, con su estado: "arroz blanco cocido"'), include_packaged: z.boolean().optional() },
      safe(async (a) => {
        const [found, portionsByFood] = await Promise.all([catalog.searchFoods(a.query, { includePackaged: a.include_packaged }), usualGrams()]);
        return found.map((f) => {
          seenFoods.add(f.id);
          const usualG = portionsByFood.get(f.id);
          return {
            id: f.id, name: f.name, source: f.source, per100: f.per100, extra100: known(f.extra100),
            ...(usualG ? { usual_grams: usualG } : {}),
            ...(f.allergens.length ? { allergens: f.allergens } : {}), ...(f.traces.length ? { may_contain: f.traces } : {}), ...(f.novaGroup ? { nova: f.novaGroup } : {}),
          };
        });
      })),

    tool('save_food', 'Da de alta un alimento en el catálogo o corrige uno existente, con los valores que da el USUARIO (etiqueta, báscula, dato propio). Con food_id corrige ese alimento; sin food_id lo crea. Corregir valores recalcula las comidas ya registradas con él. No lo uses para estimaciones tuyas: para eso basta log_meal.',
      { food_id: z.string().optional().describe('id del alimento a corregir (de search_food). Omítelo para crear uno nuevo.'), name: z.string().optional().describe('Nombre. Obligatorio al crear; al corregir, solo si hay que renombrar.'), brand: z.string().optional(), per_100: per100.optional().describe('Valores por 100 g. Obligatorio al crear.') },
      safe(async (a) => {
        const r = await foods.saveFood({ foodId: a.food_id, name: a.name, brand: a.brand, per100: a.per_100 }, { allowUpdate: ctx.isAdmin });
        return { food: { id: r.food.id, name: r.food.name, per100: r.food.per100 }, created: r.created, meals_recalculated: r.mealsRecalculated };
      })),

    tool('merge_foods', 'Fusiona dos alimentos duplicados del catálogo: lo registrado con remove_id pasa a keep_id (y se recalcula con sus valores) y remove_id se borra. Irreversible: solo cuando el usuario lo pide o lo confirma.',
      { keep_id: z.string().describe('El que se queda'), remove_id: z.string().describe('El duplicado que desaparece') },
      safe(async (a) => {
        if (!ctx.isAdmin) throw new Error('Fusionar alimentos cambia el catálogo común de todos los usuarios: solo lo puede hacer el administrador. Díselo al usuario.');
        const r = await foods.mergeFoods(a.keep_id, a.remove_id);
        return { kept: { id: r.food.id, name: r.food.name, per100: r.food.per100 }, removed: r.removedName, meals_recalculated: r.mealsRecalculated };
      })),

    tool('list_added_foods', 'Alimentos del catálogo que no son del catálogo base (estimados, importados o del usuario), con cuántas veces se han usado. Útil para revisar el catálogo y encontrar duplicados.', {},
      safe(async () => (await foods.listAddedFoods()).map((f) => ({ id: f.id, name: f.name, source: f.source, per100: f.per100, times_used: f.timesUsed })))),

    tool('save_researched_food',
      'Da de alta en el catálogo común un alimento investigado en la web. Pasa las fuentes (mínimo 3, de webs distintas) con sus valores por 100 g TAL CUAL los da cada una: la media la calcula el sistema, que descarta las incoherentes o atípicas. Si no quedan bastantes válidas, te pide otra fuente.',
      {
        name: z.string().min(2).max(120).describe('Nombre genérico en español y con su estado: "Calamar a la plancha", "Acelgas cocidas".'),
        sources: z.array(z.object({ title: z.string().describe('Nombre de la web o tabla'), url: z.string().url(), per100 })).min(2).max(6),
      },
      safe(async (a) => {
        const r = await research.saveResearchedFood(a.name, a.sources);
        if (r.ok) seenFoods.add(r.food.id);
        else if (r.existing) seenFoods.add(r.existing.id);
        hlog.info({ turnId: ctx.turnId, name: a.name, ok: r.ok, verdicts: r.verdicts }, 'alimento investigado en la web');
        return r.ok
          ? { food: { id: r.food.id, name: r.food.name, per100: r.food.per100 }, created: r.created, meals_recalculated: r.mealsRecalculated, sources: r.verdicts }
          : { saved: false, reason: r.reason, ...(r.existing ? { existing: { id: r.existing.id, name: r.existing.name, per100: r.existing.per100 } } : {}), sources: r.verdicts };
      })),

    // ── Registro y correcciones ──
    tool('log_meal', 'Registra una comida que el usuario HA COMIDO. Calcula y devuelve los totales y cómo queda el día. Nunca para propuestas o hipótesis.',
      {
        name: z.string().describe('Nombre corto del plato'),
        type: z.enum(['BREAKFAST', 'LUNCH', 'SNACK', 'DINNER', 'OTHER']).optional().describe('Omitir si el usuario no lo dice: se deduce de la hora.'),
        eaten_at: z.string().optional().describe('ISO 8601 con desfase. Omitir si es ahora.'),
        photo_path: z.string().optional().describe('Ruta de la foto del turno, si la comida viene de una foto.'),
        confidence: z.number().min(0).max(1).optional(),
        items: z.array(z.object(itemShape)).min(1),
        allow_duplicate: z.boolean().optional().describe('true solo si el usuario confirma que es OTRA comida igual a una de las últimas 3 h.'),
      },
      safe(async (a) => {
        if (!a.allow_duplicate) {
          const same = await meals.findRecentSameName(ctx.userId, a.name);
          if (same.length) {
            hlog.info({ turnId: ctx.turnId, name: a.name, duplicateOf: same[0]!.id }, 'log_meal: posible comida repetida, se pregunta al usuario');
            return {
              not_logged: true, possible_duplicate_of: compactMeal(same[0]!),
              action: 'Ya hay una comida igual registrada hace poco. Si el mensaje la describe a ella (p. ej. otra foto del mismo plato), no registres nada más. Si de verdad es otra, pregunta al usuario con suggest_replies ("Es otra", "Es la misma") y, si confirma, repite log_meal con allow_duplicate: true.',
            };
          }
        }
        const photoKey = a.photo_path ? ctx.photos.get(a.photo_path) ?? [...ctx.photos.values()][0] : undefined;
        const meal = await meals.logMeal(ctx.userId, {
          name: a.name, type: a.type ?? 'OTHER', eatenAt: a.eaten_at, confidence: a.confidence, items: a.items.map((i) => toItem(fixFood(i))),
          source: photoKey ? 'PHOTO' : 'TEXT', photoPath: photoKey,
          clientRequestId: `${ctx.turnId}:${catalog.normalizeFoodName(a.name)}`, // mismo turno + mismo plato = misma comida
        });
        // Frenos de cantidades (reglas fijas): no bloquean, pero el agente debe revisar o preguntar.
        const checks = portions.portionWarnings(meal.items.map((i) => ({ name: i.food.name, grams: i.grams })));
        if (!checks.length) return mealChanged(meal);
        hlog.warn({ turnId: ctx.turnId, mealId: meal.id, source: meal.source, checks }, 'freno de cantidades: estimación fuera de lo razonable');
        return {
          ...(await mealChanged(meal)),
          portion_checks: checks,
          portion_checks_action: 'Revisa estos gramos con la referencia de tamaño. Si te equivocaste, corrígelos con update_item_grams. Si los mantienes, díselo al usuario en una frase y ofrécele corregir (suggest_replies).',
        };
      })),
    tool('update_item_grams', 'Corrige los gramos de un ingrediente ya registrado.', { item_id: z.string(), grams: z.number() },
      safe(async (a) => mealChanged(await meals.updateItemGrams(ctx.userId, (await ids()).item(a.item_id), a.grams, 'CHAT')))),
    tool('replace_item', 'Sustituye un ingrediente por otro alimento (era quinoa, no arroz).', { item_id: z.string(), ...itemShape },
      safe(async (a) => mealChanged(await meals.replaceItemFood(ctx.userId, (await ids()).item(a.item_id), toItem(fixFood(a)), 'CHAT')))),
    tool('add_item', 'Añade un ingrediente que faltaba a una comida registrada.', { meal_id: z.string(), ...itemShape },
      safe(async (a) => mealChanged(await meals.addItem(ctx.userId, (await ids()).meal(a.meal_id), toItem(fixFood(a)), 'CHAT')))),
    tool('remove_item', 'Quita un ingrediente de una comida registrada.', { item_id: z.string() },
      safe(async (a) => mealChanged(await meals.removeItem(ctx.userId, (await ids()).item(a.item_id), 'CHAT')))),
    tool('delete_meal', 'Elimina una comida registrada por error.', { meal_id: z.string() },
      safe(async (a) => {
        const id = (await ids()).meal(a.meal_id);
        await meals.deleteMeal(ctx.userId, id, 'CHAT');
        return { deleted: id };
      })),

    // ── Ejercicio ──
    tool('search_exercise', 'Busca ejercicios en el catálogo (cardio y fuerza). Devuelve id, tipo, intensidad (MET) y músculos. Úsalo antes de log_workout o set_routine.',
      { query: z.string().describe('Nombre del ejercicio en español: "flexiones", "boxeo saco", "press banca"') },
      safe(async (a) => (await workouts.searchExercises(a.query)).map((e) => {
        seenExercises.add(e.id);
        return compactExercise(e);
      }))),
    tool('log_workout', 'Registra ejercicio que el usuario HA HECHO (nunca planes). Cada entrada lleva minutos, o bien series y repeticiones. Las calorías las calcula el sistema: devuelve las de la sesión, los músculos trabajados y cómo queda el balance del día.',
      {
        performed_at: z.string().optional().describe('ISO 8601 con desfase. Omitir si ha sido ahora o hace un rato.'),
        note: z.string().optional().describe('Nota corta opcional ("clase del gimnasio").'),
        entries: z.array(z.object({ ...exerciseShape, ...amountShape })).min(1),
      },
      safe(async (a) => {
        workouts.assertPerformedAt(a.performed_at, ctx.timezone); // como la sesión manual: nunca futuro, como mucho 6 días atrás
        const key = a.entries.map((e) => catalog.normalizeFoodName(e.exercise_id ?? e.name ?? '')).join('+').slice(0, 120);
        return workoutChanged(await workouts.logWorkout(ctx.userId, {
          source: 'TEXT', performedAt: a.performed_at, note: a.note, entries: a.entries.map((e) => toExerciseEntry(fixExercise(e))),
          clientRequestId: `${ctx.turnId}:workout:${key}`, // mismo turno + mismos ejercicios = misma sesión
        }));
      })),
    tool('update_workout_entry', 'Corrige una entrada de una sesión ya registrada (minutos, series, repeticiones o carga). Recalcula sus calorías.',
      { entry_id: z.string(), ...amountShape },
      safe(async (a) => workoutChanged(await workouts.updateWorkoutEntry(ctx.userId, meals.closestId(a.entry_id, (await workoutIds()).entryIds), { minutes: a.minutes, sets: a.sets, reps: a.reps, weightKg: a.weight_kg })))),
    tool('delete_workout', 'Elimina una sesión de ejercicio registrada por error.', { workout_id: z.string() },
      safe(async (a) => {
        const id = meals.closestId(a.workout_id, (await workoutIds()).workoutIds);
        await workouts.deleteWorkout(ctx.userId, id);
        return { deleted: id };
      })),
    tool('get_routine', 'La rutina semanal del usuario (plantilla por día de la semana) y lo que toca hoy, con lo ya hecho.', {},
      safe(async () => {
        const [routine, todayPlan] = await Promise.all([routines.getRoutine(ctx.userId), routines.routineToday(ctx.userId)]);
        return {
          routine: routine ? compactRoutine(routine) : null,
          today: { date: todayPlan.date, day: WEEKDAYS[todayPlan.weekday], confirmed: Boolean(todayPlan.workoutId), items: todayPlan.items.map((i) => ({ exercise: i.exercise.name, ...amountOf(i), done: i.done, estimated_kcal: i.estimatedKcal })) },
        };
      })),
    tool('set_routine', 'Guarda la rutina semanal ENTERA (reemplaza a la anterior): para cambiar un día, lee antes get_routine y envía todos los días. Una rutina es una plantilla: no registra ejercicio hecho.',
      {
        name: z.string().describe('Nombre corto de la rutina'),
        items: z.array(z.object({ weekday: z.number().int().min(1).max(7).describe('1 = lunes … 7 = domingo'), ...exerciseShape, ...amountShape })),
      },
      safe(async (a) => compactRoutine(await routines.setRoutine(ctx.userId, { name: a.name, items: a.items.map((i) => ({ weekday: i.weekday, ...toExerciseEntry(fixExercise(i)) })) })))),

    // ── Entrenamiento, suplementos y sueño ──
    tool('get_training_week',
      'Resumen de entrenamiento de un periodo, calculado por el sistema: series por músculo frente a su zona orientativa (zone: none | below | in | above) y frente al periodo ' +
      'anterior (previous_sets), músculo menos trabajado, progreso por ejercicio de fuerza (trend: up | same | down | new, comparando la última sesión con la anterior), ' +
      'proteína en los días de fuerza frente al objetivo, proteína recomendada por kilo según entrene fuerza o no, sueño medio, días con creatina y cambio de peso. ' +
      'Úsalo antes de opinar sobre entrenamiento, progreso muscular, descanso o suplementos. No calcules nada de esto a mano.',
      { period: z.enum(LOAD_PERIODS).optional().describe('7d = últimos 7 días (por defecto) · week = semana natural · 30d = últimos 30 días · month = mes natural') },
      safe(async (a) => {
        const t = await training.getTrainingSummary(ctx.userId, time.today(ctx.timezone), a.period ?? '7d');
        return {
          from: t.from, to: t.to, days: t.days, sessions: t.sessions, strength_days: t.strengthDays, cardio_minutes: t.cardioMinutes, exercise_kcal: t.kcal,
          // Zona orientativa de series por músculo para ESTE periodo (10-20 por semana). Es una referencia, no una obligación.
          sets_reference: t.setsReference,
          muscles: t.muscles.map((m) => ({ muscle: m.label, sets: m.sets, previous_sets: m.previousSets, zone: m.zone, ...(m.cardioMinutes ? { cardio_minutes: m.cardioMinutes } : {}) })),
          least_worked: t.leastWorked ? MUSCLE_LABEL[t.leastWorked] : null,
          progress: t.progress.map((p) => ({ exercise: p.exercise, sessions: p.sessions, trend: p.trend, last: p.last, ...(p.previous ? { previous: p.previous } : {}) })),
          protein: {
            per_kg_target: t.protein.perKgTarget, strength_training: t.protein.strengthTraining, ...(t.protein.targetG ? { target_g: t.protein.targetG } : {}), current_goal_g: t.protein.goalG,
            strength_days_logged: t.protein.strengthDaysLogged, strength_days_on_target: t.protein.strengthDaysOnTarget, ...(t.protein.avgOnStrengthDaysG !== null ? { avg_on_strength_days_g: t.protein.avgOnStrengthDaysG } : {}),
          },
          // nights = noches apuntadas; con menos de 3 la media no dice nada.
          sleep: { avg_hours: t.sleep.avgHours, nights: t.sleep.nights },
          creatine: { days_taken: t.creatine.daysTaken, of_days: t.creatine.days },
          weight: { latest_kg: t.weight.latestKg, ...(t.weight.changeKg !== null ? { change_kg: t.weight.changeKg, since: t.weight.fromDate } : {}) },
        };
      })),
    tool('log_supplement', 'Marca que el usuario HA TOMADO un suplemento (o lo desmarca con taken: false). Uno por día y suplemento. La proteína en polvo no va aquí: es comida y se registra con log_meal.',
      {
        supplement: z.enum(SUPPLEMENTS).describe('creatina · omega3 · vitamina_d · magnesio · multivitaminico · cafeina (pastillas o preentreno; el café se registra como comida)'),
        dose_g: z.number().optional().describe('Dosis en gramos, solo si la dice ("5 g de creatina").'),
        date: z.string().optional().describe('AAAA-MM-DD. Omitir si es hoy.'),
        taken: z.boolean().optional().describe('false para desmarcar una toma apuntada por error.'),
      },
      safe(async (a) => {
        const w = await wellbeing.setSupplement(ctx.userId, a.supplement, { taken: a.taken ?? true, doseG: a.dose_g, date: a.date });
        const s = w.supplements.find((x) => x.supplement === a.supplement)!;
        return { date: w.date, supplement: s.label, taken: s.taken, ...(s.doseG ? { dose_g: s.doseG } : {}), days_last_7: s.daysLast7 };
      })),
    tool('log_sleep', 'Apunta cuántas horas ha dormido el usuario. La noche se guarda en el día en que se despierta ("hoy he dormido 6 horas" = hoy).',
      { hours: z.number().describe('Horas dormidas (7,5 = siete horas y media).'), date: z.string().optional().describe('AAAA-MM-DD del día en que se despertó. Omitir si es la noche pasada.') },
      safe(async (a) => {
        const w = await wellbeing.setSleep(ctx.userId, a.hours, a.date);
        return { date: w.date, hours: w.sleep.hours, avg_last_7: w.sleep.avg7, nights_last_7: w.sleep.nights7 };
      })),

    // ── Lectura ──
    tool('get_day', 'Comidas, totales, objetivo, lo que falta, ejercicio hecho y balance de energía de un día. Sin fecha = hoy.', { date: z.string().optional().describe('AAAA-MM-DD') },
      safe(async (a) => {
        const now = time.nutritionDay(new Date(), ctx.timezone);
        const day = await summaries.getDay(ctx.userId, a.date ?? now.date);
        // El objetivo del día ya incluye la mitad de las kcal de ejercicio (solo kcal; los macros son los de base).
        const left = (k: 'kcal' | 'proteinG' | 'carbsG' | 'fatG') => Math.round(day.goalAdjusted[k] - day.totals[k]);
        return {
          date: day.date, now: `${now.date} ${hhmm(now.minutes)}`, goal: day.goalAdjusted, ...(day.exercise.kcal > 0 ? { base_goal_kcal: day.goal.kcal } : {}), totals: day.totals,
          remaining: { kcal: left('kcal'), proteinG: left('proteinG'), carbsG: left('carbsG'), fatG: left('fatG') },
          // g = suma del día; coverage = parte de las kcal con ese dato (por debajo de 0.85 la suma es un mínimo).
          extras: day.extras, extras_reference: day.extraRefs,
          meals: day.meals.map(compactMeal),
          // kcal de ejercicio NETAS (por encima del reposo). energy: gasto = basal + movimiento diario + ejercicio; balance = comido − gasto.
          exercise: { kcal: day.exercise.kcal, muscles: { primary: day.exercise.primaryMuscles, secondary: day.exercise.secondaryMuscles }, workouts: day.exercise.workouts.map(compactWorkout) },
          energy: day.energy,
        };
      })),
    tool('get_history',
      'Resumen diario de los últimos N días (kcal y macros) y la media de los días con datos. Incluye week_quality: calidad de la dieta de los últimos 7 días ' +
      '(plantas distintas, fermentados, fruta y verdura al día, legumbres, pescado azul, % de kcal ultraprocesadas, unidades de alcohol y media diaria de 6 micronutrientes ' +
      'frente a su referencia). Cada indicador lleva coverage (parte de lo comido con ese dato); con at_least: true la cifra es un mínimo, dilo así y no lo presentes como carencia.',
      { days: z.number().int().min(2).max(60) },
      safe(async (a) => {
        const today = time.today(ctx.timezone);
        const [days, q] = await Promise.all([summaries.getRange(ctx.userId, today, a.days), quality.getWeekQuality(ctx.userId, today)]);
        const cov = (c: { coverage: number; atLeast: boolean }) => ({ coverage: c.coverage, ...(c.atLeast ? { at_least: true } : {}) });
        return {
          days: days.filter((d) => d.mealCount > 0), average: summaries.averageOf(days), goal: await users.getGoal(ctx.userId),
          week_quality: {
            from: q.from, to: q.to, days_with_data: q.daysWithData,
            plants: { count: q.plants.count, target: q.plants.target, names: q.plants.names, ...cov(q.plants) },
            fermented_servings: { value: q.fermented.servings, ...cov(q.fermented) },
            fruit_veg_servings_per_day: { value: q.fruitVeg.servingsPerDay, reference: q.fruitVeg.reference, ...cov(q.fruitVeg) },
            legume_meals: { value: q.legumes.times, ...cov(q.legumes) },
            oily_fish_meals: { value: q.oilyFish.times, ...cov(q.oilyFish) },
            ultra_processed_pct_kcal: { value: q.ultraProcessed.pctKcal, ...cov(q.ultraProcessed) },
            alcohol_units: { value: q.alcohol.units, ...cov(q.alcohol) },
            // Media diaria frente al valor de referencia de nutrientes de la UE (el de las etiquetas), no una pauta personal.
            micros: q.micros.map((m) => ({ nutrient: MICRO_LABEL[m.key], daily_avg: m.dailyAvg, unit: MICRO_UNIT[m.key], reference: m.reference, pct: m.pct, ...cov(m) })),
          },
        };
      })),
    tool('get_profile',
      'Ficha del usuario (altura, edad, sexo, actividad, meta, restricciones/alergias, dieta, notas), objetivo diario vigente, ' +
      'objetivo sugerido por cálculo, evolución del peso y sus reglas personales aceptadas. Léelo antes de aconsejar o proponer comidas.', {},
      safe(async () => {
        const [goal, card, suggested, preferences, weights, accepted] = await Promise.all([
          users.getGoal(ctx.userId), profile.getProfile(ctx.userId), profile.suggestGoal(ctx.userId), users.getPreferences(ctx.userId),
          users.listWeights(ctx.userId, time.today(ctx.timezone), 60), learning.listLearnings(ctx.userId, 'ACCEPTED'),
        ]);
        return {
          profile: card, goal, suggested_goal: suggested, preferences, weights: weights.slice(-12),
          personal_rules: accepted.filter((l) => l.scope === 'PERSONAL').map((l) => l.rule),
        };
      })),
    tool('update_profile',
      'Guarda en la ficha lo que el usuario cuenta de sí mismo: altura, fecha de nacimiento (AAAA-MM-DD), sexo, actividad, meta, ' +
      'restricciones/alergias, dieta o notas. Pasa solo los campos nuevos. En textos (restrictions, diet, notes) envía el texto COMPLETO ' +
      'resultante, sumando lo que ya había. No guardes suposiciones: solo lo que el usuario dice. El peso va con log_weight.',
      {
        heightCm: z.number().int().optional(), birthDate: z.string().optional(), sex: z.enum(['MALE', 'FEMALE']).optional(),
        activityLevel: z.enum(['SEDENTARY', 'LIGHT', 'MODERATE', 'HIGH', 'VERY_HIGH']).optional().describe('Solo el DÍA A DÍA (trabajo, caminar), SIN deporte: el deporte se registra aparte con log_workout. SEDENTARY sentado casi todo el día · LIGHT algo de pie o caminando · MODERATE de pie o caminando buena parte del día · HIGH trabajo físico · VERY_HIGH trabajo físico muy duro'),
        goalType: z.enum(['LOSE', 'MAINTAIN', 'GAIN']).optional(),
        restrictions: z.string().optional().describe('Alergias, intolerancias, alimentos que no come'),
        diet: z.string().optional().describe('Tipo de dieta o estilo: vegetariana, mediterránea, ayuno 16/8…'),
        notes: z.string().optional().describe('Horarios, entrenamiento, gustos y contexto útil para el coach'),
      },
      safe(async (a) => {
        const card = await profile.updateProfile(ctx.userId, a);
        return { profile: card, suggested_goal: await profile.suggestGoal(ctx.userId) };
      })),
    tool('apply_suggested_goal', 'Fija como objetivo diario el objetivo sugerido por cálculo (ver get_profile). Solo si el usuario lo acepta.', {},
      safe(async () => {
        const s = await profile.suggestGoal(ctx.userId);
        if (!s.goal) return { applied: false, missing: s.missing };
        return { applied: true, goal: await users.setGoal(ctx.userId, s.goal), explanation: s.explanation };
      })),

    // ── Perfil ──
    tool('log_weight', 'Anota el peso corporal del usuario.', { kg: z.number(), date: z.string().optional() },
      safe(async (a) => users.logWeight(ctx.userId, a.kg, a.date))),
    tool('set_goal', 'Cambia el objetivo diario. Solo cuando el usuario lo pide explícitamente.', { kcal: z.number(), proteinG: z.number(), carbsG: z.number(), fatG: z.number() },
      safe(async (a) => users.setGoal(ctx.userId, a))),

    // ── Interfaz ──
    tool('suggest_replies', 'Muestra al usuario 2-4 respuestas rápidas pulsables bajo tu mensaje.', { options: z.array(z.string().max(40)).min(2).max(4) },
      safe(async (a) => {
        emit({ type: 'choices', options: a.options });
        return { shown: a.options.length };
      })),

    // ── Aprendizaje ──
    tool('get_pending_corrections', 'Correcciones del usuario aún no estudiadas (antes → después).', {},
      safe(async () => {
        const pending = await learning.pendingCorrections(ctx.userId);
        ctx.studiedCorrections.push(...pending.map((c) => c.id));
        return pending;
      })),
    tool('list_learnings', 'Reglas ya propuestas, aceptadas y rechazadas por el usuario.', {},
      safe(async () => (await learning.listLearnings(ctx.userId)).map((l) => ({ title: l.title, rule: l.rule, status: l.status })))),
    tool('propose_learning', 'Propone una regla nueva. No entra en vigor hasta que el usuario la valida en el chat.',
      {
        scope: z.enum(['FOOD', 'PERSONAL']).describe('FOOD: sobre un alimento o plato y válida para cualquiera (valores, raciones típicas de un plato); se comparte con todos los usuarios. PERSONAL: hábito, gusto o ración de ESTE usuario; solo se aplica a él.'),
        title: z.string(), rule: z.string(), evidence: z.string(), confidence: z.number().min(0).max(1),
      },
      safe(async (a) => {
        const l = await learning.proposeLearning(ctx.userId, a);
        if (l.status === 'PROPOSED') emit({ type: 'learning', learningId: l.id });
        return { learning_id: l.id, status: l.status };
      })),
  ];

  // `tools` se devuelve además para poder llamar a los manejadores en los tests, sin modelo.
  return { server: createSdkMcpServer({ name: SERVER, version: '0.1.0', tools }), toolNames: tools.map((t) => toolName(t.name)), tools };
}
