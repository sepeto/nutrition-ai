// Lógica pura de la sección Ejercicio: textos de cantidades y músculos, escala de barras, filas del editor de rutina
// ↔ cuerpo del PUT, y el panel «Añadir ejercicio» (filtros, cantidad de partida, atajos, − y +, entrada para la API).
import { describe, expect, it } from 'vitest';
import { CatalogEntryInputSchema, RoutineInputSchema, type ExerciseDTO, type RoutineDTO } from '@nutrition/shared';
import {
  AMOUNT_PRESETS, amountMode, amountText, defaultAmount, exerciseLevels, filterExercises, groupByWeekday, loadText, muscleNames, newRoutineRow, nudge, parseAmount,
  routineToRows, rowAmount, rowsToRoutineInput, toEntryInput, weekBarScale, weekdayName, withAmount, workoutTitle,
  correctedAmount, stretchesForDay, STRETCH_AMOUNT, aroundExercise, WARMUP_AMOUNT, mainWork, dayPhrase, lastWorkedText, placeLabel, suggestionsIn, REASON_LABEL, PERIOD_WHEN, setsDelta, effectiveToday, entryPatch, kcalText, lateNightNote, LEVEL_LABEL, levelHelp, sessionKind, starterExercises, workedText, shortName, suggestionWhy, suggestionsOfPart, stretchesOfPart, previewLead, stretchLead, isNeckHold, effortOf,
} from '../lib/exerciseLogic';

const ex = (over: Partial<ExerciseDTO> & { id: string; name: string }): ExerciseDTO => ({
  kind: 'STRENGTH', met: 5, secondsPerRep: 3, primaryMuscles: [], secondaryMuscles: [], equipment: 'NONE', videoUrl: null, animation: null, source: 'CATALOG', parts: [], stretch: false, warmup: false, howTo: [], focus: [], ...over,
});
const flexiones = ex({ id: 'f', name: 'Flexiones', primaryMuscles: ['pecho', 'triceps'], secondaryMuscles: ['hombros'] });
const press = ex({ id: 'p', name: 'Press de hombros', primaryMuscles: ['hombros'], secondaryMuscles: ['triceps'], equipment: 'DUMBBELLS' });
const boxeo = ex({ id: 'b', name: 'Boxeo', kind: 'CARDIO', primaryMuscles: ['hombros'], secondaryMuscles: ['pecho'] });
const plancha = ex({ id: 'pl', name: 'Plancha', secondsPerRep: 1, primaryMuscles: ['abdominales'] });
const catalog = [press, flexiones, boxeo, plancha];

describe('textos', () => {
  it('cantidad: minutos, series × reps, segundos en isométricos y carga', () => {
    expect(amountText({ minutes: 60, sets: null, reps: null, weightKg: null })).toBe('60 min');
    expect(amountText({ minutes: null, sets: 3, reps: 15, weightKg: null }, flexiones)).toBe('3 × 15');
    expect(amountText({ minutes: null, sets: 3, reps: 45, weightKg: null }, plancha)).toBe('3 × 45 s');
    expect(amountText({ minutes: null, sets: 3, reps: 12, weightKg: 12.5 }, press)).toBe('3 × 12 · 12,5 kg');
    expect(amountText({ minutes: null, sets: null, reps: null, weightKg: null })).toBe('—');
  });

  it('músculos en una frase y días de la semana', () => {
    expect(muscleNames([])).toBe('');
    expect(muscleNames(['pecho'])).toBe('pecho');
    expect(muscleNames(['hombros', 'pecho', 'triceps'])).toBe('hombros, pecho y tríceps');
    expect(weekdayName(1)).toBe('Lunes');
    expect(weekdayName(7)).toBe('Domingo');
  });

  it('título de una sesión: sus ejercicios, sin repetir', () => {
    const entry = (exercise: ExerciseDTO) => ({ id: exercise.id, exercise, kcal: 1, minutes: null, sets: 1, reps: 1, weightKg: null });
    expect(workoutTitle({ source: 'TEXT', entries: [entry(boxeo), entry(flexiones), entry(flexiones)] })).toBe('Boxeo, Flexiones');
    expect(workoutTitle({ source: 'TEXT', entries: [] })).toBe('Sesión sin ejercicios');
  });
});

describe('selector de ejercicios', () => {
  const curl = ex({ id: 'c', name: 'Curl de bíceps', primaryMuscles: ['biceps'], equipment: 'DUMBBELLS' });
  const banca = ex({ id: 'pb', name: 'Press de banca', primaryMuscles: ['pecho'], secondaryMuscles: ['hombros'], equipment: 'GYM' });
  const all = [...catalog, curl, banca];

  it('busca sin tildes ni mayúsculas y por varias palabras', () => {
    expect(filterExercises(all, { query: 'BICEPS' }).map((e) => e.name)).toEqual(['Curl de bíceps']);
    expect(filterExercises(all, { query: 'press hombros' }).map((e) => e.name)).toEqual(['Press de hombros']);
    expect(filterExercises(all, {}).map((e) => e.name)).toEqual(['Boxeo', 'Curl de bíceps', 'Flexiones', 'Plancha', 'Press de banca', 'Press de hombros']);
    expect(filterExercises(all, { query: 'zzz' })).toEqual([]);
  });

  it('filtros: en casa, mancuernas, gimnasio y cardio; se combinan con el músculo', () => {
    expect(filterExercises(all, { place: 'home' }).map((e) => e.name)).toEqual(['Boxeo', 'Flexiones', 'Plancha']);
    expect(filterExercises(all, { place: 'dumbbells' }).map((e) => e.name)).toEqual(['Curl de bíceps', 'Press de hombros']);
    expect(filterExercises(all, { place: 'gym' }).map((e) => e.name)).toEqual(['Press de banca']);
    expect(filterExercises(all, { place: 'cardio' }).map((e) => e.name)).toEqual(['Boxeo']);
    // Por músculo: primero los que lo tienen de principal, luego los de apoyo.
    expect(filterExercises(all, { muscle: 'hombros' }).map((e) => e.name)).toEqual(['Boxeo', 'Press de hombros', 'Flexiones', 'Press de banca']);
    expect(filterExercises(all, { muscle: 'hombros', place: 'gym' }).map((e) => e.name)).toEqual(['Press de banca']);
    expect(filterExercises(all, { muscle: 'gemelos' })).toEqual([]);
  });

  it('mini figura: principales fuerte y de apoyo suave', () => {
    expect(exerciseLevels(flexiones)).toEqual({ pecho: 3, triceps: 3, hombros: 1 });
  });
});

describe('cantidad en el panel', () => {
  const none = { minutes: null, sets: null, reps: null, weightKg: null };

  it('cómo se mide cada ejercicio y de qué cantidad se parte', () => {
    expect([boxeo, plancha, flexiones].map(amountMode)).toEqual(['minutes', 'hold', 'reps']);
    expect(defaultAmount(boxeo)).toEqual({ ...none, minutes: 30 });
    expect(defaultAmount(flexiones)).toEqual({ ...none, sets: 3, reps: 12 });
    expect(defaultAmount(plancha)).toEqual({ ...none, sets: 3, reps: 30 });
    // Lo último que hizo esa persona, si encaja con el tipo de ejercicio.
    expect(defaultAmount(flexiones, { ...none, sets: 4, reps: 20, weightKg: 5 })).toEqual({ ...none, sets: 4, reps: 20, weightKg: 5 });
    expect(defaultAmount(boxeo, { ...none, minutes: 45 })).toEqual({ ...none, minutes: 45 });
    expect(defaultAmount(flexiones, { ...none, minutes: 10 })).toEqual({ ...none, sets: 3, reps: 12 });
    expect(AMOUNT_PRESETS.reps.map((p) => p.label)).toEqual(['3 × 10', '3 × 15', '4 × 12']);
    expect(AMOUNT_PRESETS.minutes.map((p) => p.minutes)).toEqual([15, 30, 45, 60]);
  });

  it('− y +: minutos y segundos de 5 en 5, series de 1 en 1, carga de 2,5 en 2,5 y nunca fuera de rango', () => {
    expect(nudge('minutes', 30, 1)).toBe(35);
    expect(nudge('minutes', 32, 1)).toBe(35);
    expect(nudge('minutes', 32, -1)).toBe(30);
    expect(nudge('minutes', 3, -1)).toBe(1);
    expect(nudge('sets', 3, -1)).toBe(2);
    expect(nudge('sets', 1, -1)).toBe(1);
    expect(nudge('reps', 12, 1)).toBe(13);
    expect(nudge('reps', 30, 1, true)).toBe(35);
    expect(nudge('weightKg', null, 1)).toBe(2.5);
    expect(nudge('weightKg', 2.5, -1)).toBeNull();
    expect(nudge('weightKg', 400, 1)).toBe(400);
    expect(nudge('sets', 30, 1)).toBe(30);
  });

  it('lo tecleado: coma decimal, topes y vacío', () => {
    expect(parseAmount('reps', '15')).toBe(15);
    expect(parseAmount('reps', '0')).toBe(1);
    expect(parseAmount('sets', '999')).toBe(30);
    expect(parseAmount('weightKg', '12,5')).toBe(12.5);
    expect(parseAmount('weightKg', '0')).toBeNull();
    expect(parseAmount('minutes', '')).toBeNull();
    expect(parseAmount('minutes', 'abc')).toBeNull();
  });

  it('entrada para la API: válida para el esquema del servidor', () => {
    const strength = toEntryInput(flexiones, { ...none, sets: 3, reps: 15, weightKg: 10 });
    const cardio = toEntryInput(boxeo, { ...none, minutes: 60, weightKg: 5 });
    expect(strength).toEqual({ exerciseId: 'f', sets: 3, reps: 15, weightKg: 10 });
    expect(cardio).toEqual({ exerciseId: 'b', minutes: 60 });
    expect(toEntryInput(flexiones, { ...none, sets: 3, reps: 15 })).toEqual({ exerciseId: 'f', sets: 3, reps: 15 });
    for (const e of [strength, cardio]) expect(CatalogEntryInputSchema.safeParse(e).success).toBe(true);
  });

  it('etiqueta de un músculo: series, cardio o sin trabajar', () => {
    expect(loadText({ sets: 3, cardioMinutes: 0 }, 'day')).toBe('3 series hoy');
    expect(loadText({ sets: 1, cardioMinutes: 0 }, 'day')).toBe('1 serie hoy');
    expect(loadText({ sets: 1.5, cardioMinutes: 60 }, 'week')).toBe('1,5 series y 60 min de cardio esta semana');
    expect(loadText({ sets: 0, cardioMinutes: 0 }, 'week')).toBe('Sin trabajar esta semana');
    expect(loadText({ sets: 12, cardioMinutes: 0 }, 'week', PERIOD_WHEN['30d'])).toBe('12 series en 30 días');
    expect(loadText({ sets: 3, cardioMinutes: 0 }, 'day', PERIOD_WHEN.month)).toBe('3 series hoy');
    expect(setsDelta(6, 4)).toEqual({ text: '▲ 2', label: '2 series más que en el periodo anterior' });
    expect(setsDelta(1.5, 4)?.text).toBe('▼ 2,5');
    expect(setsDelta(4, 4)).toBeNull();
    expect(setsDelta(0, undefined)).toBeNull();
  });
});

describe('al tocar un músculo', () => {
  it('dice cuándo se trabajó por última vez, sin aconsejar', () => {
    expect(lastWorkedText(null)).toBe('Aún no lo has trabajado.');
    expect(lastWorkedText(0)).toBe('Lo has trabajado hoy.');
    expect(lastWorkedText(1)).toBe('Última vez: ayer.');
    expect(lastWorkedText(3)).toBe('Última vez: hace 3 días.');
    expect(lastWorkedText(9)).toBe('Hace 9 días que no lo trabajas.');
  });

  it('dónde se hace cada ejercicio y filtro por sitio sin cambiar el orden del servidor', () => {
    const run = ex({ id: 'r', name: 'Remo en máquina', kind: 'CARDIO', equipment: 'GYM' });
    const gym = ex({ id: 'g', name: 'Press de banca', equipment: 'GYM' });
    const home = ex({ id: 'h', name: 'Flexiones', equipment: 'NONE' });
    expect([run, gym, home].map(placeLabel)).toEqual(['Cardio', 'Gimnasio', 'En casa']);
    const list = [gym, run, home].map((exercise) => ({ exercise, reason: 'primary' as const, last: null }));
    expect(suggestionsIn(list, null).map((s) => s.exercise.id)).toEqual(['g', 'r', 'h']);
    expect(suggestionsIn(list, 'home').map((s) => s.exercise.id)).toEqual(['h']);
    expect(suggestionsIn(list, 'gym').map((s) => s.exercise.id)).toEqual(['g', 'r']);
    expect(REASON_LABEL).toEqual({ usual: 'Lo sueles hacer', primary: 'Músculo principal' });
  });
});

describe('barras de la semana', () => {
  it('la escala deja sitio a la franja y a la barra más larga', () => {
    const s = weekBarScale(6, { min: 10, max: 20 });
    expect(s.top).toBe(25);
    expect(s.bandLeft).toBe(40);
    expect(s.bandWidth).toBe(40);
    expect(s.width(12.5)).toBe(50);
    expect(weekBarScale(50, { min: 10, max: 20 }).width(50)).toBe(100);
    expect(weekBarScale(0, { min: 0, max: 0 }).width(0)).toBe(0);
  });

});

describe('editor de rutina', () => {
  const routine: RoutineDTO = {
    id: 'r', name: 'Casa', updatedAt: '2026-11-28T10:00:00Z', endsOn: null, expired: false,
    items: [
      { id: 'i1', weekday: 1, exercise: flexiones, minutes: null, sets: 3, reps: 15, weightKg: null },
      { id: 'i2', weekday: 6, exercise: boxeo, minutes: 60, sets: null, reps: null, weightKg: null },
      { id: 'i3', weekday: 1, exercise: press, minutes: null, sets: 3, reps: 12, weightKg: 7.5 },
    ],
  };

  it('rutina → filas → cuerpo del PUT, válido para el esquema del servidor', () => {
    const rows = routineToRows(routine);
    expect(rows[2]).toMatchObject({ key: 'i3', sets: '3', reps: '12', weightKg: '7,5', minutes: '' });
    expect(groupByWeekday(rows).map((d) => d.length)).toEqual([2, 0, 0, 0, 0, 1, 0]);
    const out = rowsToRoutineInput(' Casa ', rows);
    expect(out).toEqual({ ok: true, input: { name: 'Casa', items: [
      { weekday: 1, exerciseId: 'f', sets: 3, reps: 15, weightKg: null },
      { weekday: 1, exerciseId: 'p', sets: 3, reps: 12, weightKg: 7.5 },
      { weekday: 6, exerciseId: 'b', minutes: 60, weightKg: null },
    ] } });
    expect(RoutineInputSchema.safeParse(out.ok && out.input).success).toBe(true);
    expect(routineToRows(null)).toEqual([]);
  });

  it('fila nueva con cantidad de partida según el tipo', () => {
    expect(newRoutineRow(3, boxeo, 'k')).toMatchObject({ weekday: 3, minutes: '30', sets: '', reps: '' });
    expect(newRoutineRow(3, flexiones, 'k')).toMatchObject({ minutes: '', sets: '3', reps: '12', weightKg: '' });
  });

  it('fila ↔ cantidad en números, para los controles y la vista previa', () => {
    const row = newRoutineRow(1, flexiones, 'k');
    expect(rowAmount(row)).toEqual({ minutes: null, sets: 3, reps: 12, weightKg: null });
    expect(rowAmount({ ...row, reps: '' }).reps).toBeNull();
    expect(withAmount(row, { minutes: null, sets: 4, reps: 8, weightKg: 12.5 })).toMatchObject({ sets: '4', reps: '8', weightKg: '12,5', minutes: '' });
    expect(rowAmount(newRoutineRow(1, boxeo, 'c'))).toEqual({ minutes: 30, sets: null, reps: null, weightKg: null });
  });

  it('avisa de lo evidente antes de ir al servidor', () => {
    const row = newRoutineRow(2, flexiones, 'k');
    expect(rowsToRoutineInput('', [row])).toEqual({ ok: false, error: 'Ponle un nombre a la rutina.' });
    expect(rowsToRoutineInput('R', [{ ...row, reps: '' }])).toMatchObject({ ok: false, error: expect.stringContaining('Flexiones (martes)') });
    expect(rowsToRoutineInput('R', [{ ...row, sets: '2,5' }]).ok).toBe(false);
    expect(rowsToRoutineInput('R', [{ ...row, weightKg: 'abc' }]).ok).toBe(false);
    expect(rowsToRoutineInput('R', [{ ...newRoutineRow(2, boxeo, 'c'), minutes: '0' }]).ok).toBe(false);
    expect(rowsToRoutineInput('R', [])).toEqual({ ok: true, input: { name: 'R', items: [] } });
  });
});

describe('pestaña: días, textos y correcciones', () => {
  it('el «hoy» de la cabecera es el más reciente entre /api/meta y la rutina del servidor (cambio de día a las 7:00)', () => {
    // La app quedó abierta de madrugada: meta dice viernes 27 y la rutina, pedida después de las 7:00, ya es del sábado 28.
    expect(effectiveToday('2026-11-27', '2026-11-28')).toBe('2026-11-28');
    expect(effectiveToday('2026-11-28', '2026-11-28')).toBe('2026-11-28');
    expect(effectiveToday('2026-11-28', '2026-11-27')).toBe('2026-11-28'); // una respuesta vieja en caché no hace retroceder
    expect(effectiveToday('2026-11-27', undefined)).toBe('2026-11-27');
    expect(effectiveToday(undefined, undefined)).toBeUndefined();
  });

  it('de madrugada explica a qué día cuenta; de día, nada', () => {
    expect(lateNightNote('2026-11-27', 1440 + 90)).toBe('Hasta las 7:00 cuenta como viernes.');
    expect(lateNightNote('2026-11-27', 12 * 60)).toBeNull();
  });

  it('a qué día se añade, dicho claro', () => {
    expect(dayPhrase('2026-11-28', '2026-11-28')).toBe('hoy, sábado 28');
    expect(dayPhrase('2026-11-27', '2026-11-28')).toBe('ayer, viernes 27');
    expect(dayPhrase('2026-11-24', '2026-11-28')).toBe('el martes 24');
    expect(dayPhrase('2026-10-31', '2026-11-01')).toBe('ayer, sábado 31');
  });

  it('kcal siempre en enteros, con miles a partir de 10.000', () => {
    expect(kcalText(8.5)).toBe('9');
    expect(kcalText(0)).toBe('0');
    expect(kcalText(0.3)).toBe('<1');
    expect(kcalText(268.4)).toBe('268');
    expect(kcalText(12345.6)).toBe('12.346');
  });

  it('un solo vocabulario de intensidad y su explicación con los umbrales del backend', () => {
    expect([...LEVEL_LABEL]).toEqual(['Sin trabajar', 'Ligero', 'Medio', 'Intenso']);
    expect(levelHelp('day')).toContain('Intenso: 6 o más');
    expect(levelHelp('day')).toContain('menos de 3 series');
    expect(levelHelp('week')).toContain('Intenso: 10 o más');
    expect(levelHelp('week')).toContain('de 5 a 9');
    expect(levelHelp('week', { weeks: 4, when: 'este mes' })).toContain('Intenso: 40 o más');
    expect(levelHelp('week', { weeks: 4, when: 'este mes' })).toContain('series este mes');
    expect(levelHelp('day', { weeks: 4, when: 'este mes' })).toContain('Intenso: 6 o más');
  });

  it('nombra principales y de apoyo', () => {
    expect(workedText(['pecho', 'triceps'], ['hombros'])).toBe('Trabajas pecho y tríceps; de apoyo, hombros.');
    expect(workedText(['pecho'], [])).toBe('Trabajas pecho.');
    expect(workedText([], ['gemelos'])).toBe('De apoyo: gemelos.');
    expect(workedText([], [])).toBe('');
  });

  it('tipo de sesión para su icono', () => {
    expect(sessionKind([{ exercise: boxeo }])).toBe('cardio');
    expect(sessionKind([{ exercise: flexiones }, { exercise: press }])).toBe('strength');
    expect(sessionKind([{ exercise: flexiones }, { exercise: boxeo }])).toBe('mixed');
  });

  it('una entrada de fuerza guardada en minutos se puede corregir a series × repeticiones', () => {
    const inMinutes = { minutes: 20, sets: null, reps: null, weightKg: null };
    const touched = correctedAmount(flexiones, inMinutes, { ...inMinutes, sets: 4 });
    expect(touched).toEqual({ minutes: null, sets: 4, reps: 12, weightKg: null });
    expect(entryPatch(touched)).toEqual({ sets: 4, reps: 12, weightKg: null });
    expect(correctedAmount(plancha, inMinutes, { ...inMinutes, reps: 45 })).toEqual({ minutes: null, sets: 3, reps: 45, weightKg: null });
    // Cambiar solo la carga no convierte nada; el cardio sigue en minutos.
    expect(correctedAmount(flexiones, inMinutes, { ...inMinutes, weightKg: 10 })).toEqual({ ...inMinutes, weightKg: 10 });
    expect(entryPatch(correctedAmount(boxeo, inMinutes, { ...inMinutes, minutes: 25 }))).toEqual({ minutes: 25 });
    const normal = { minutes: null, sets: 3, reps: 10, weightKg: 20 };
    expect(correctedAmount(flexiones, normal, { ...normal, reps: 11 })).toEqual({ ...normal, reps: 11 });
  });

  it('los controles no dejan pasar de los topes del servidor', () => {
    expect(nudge('minutes', 480, 1)).toBe(480);
    expect(parseAmount('minutes', '900')).toBe(480);
    expect(nudge('sets', 30, 1)).toBe(30);
    expect(parseAmount('reps', '999')).toBe(300);
  });

  it('«para empezar»: los ejercicios básicos que existan en el catálogo, sin repetir', () => {
    const caminar = ex({ id: 'c', name: 'Caminar a paso ligero', kind: 'CARDIO' });
    expect(starterExercises([press, flexiones, plancha, caminar]).map((e) => e.name)).toEqual(['Caminar a paso ligero', 'Flexiones', 'Plancha']);
    expect(starterExercises([press])).toEqual([]);
  });
});

describe('partes del músculo y estiramientos', () => {
  const sug = (exercise: ExerciseDTO, reason: 'usual' | 'primary' = 'primary') => ({ exercise, reason, last: null });
  const inclinado = ex({ id: 'i', name: 'Press inclinado', primaryMuscles: ['pecho'], secondaryMuscles: ['hombros'], parts: ['pecho.superior', 'hombros.anterior'] });
  const banca = ex({ id: 'bb', name: 'Press de banca', primaryMuscles: ['pecho'], parts: ['pecho.medio'] });
  const burpees = ex({ id: 'bu', name: 'Burpees', primaryMuscles: ['pecho'] });
  const puerta = ex({ id: 'e1', name: 'Estiramiento de pecho en la puerta', primaryMuscles: ['pecho'], secondsPerRep: 1, stretch: true });
  const manos = ex({ id: 'e2', name: 'Estiramiento de pecho con manos atrás', primaryMuscles: ['pecho', 'hombros'], secondsPerRep: 1, stretch: true, parts: ['hombros.anterior'] });
  const cruzado = ex({ id: 'e3', name: 'Estiramiento de hombro cruzado', primaryMuscles: ['hombros'], secondsPerRep: 1, stretch: true, parts: ['hombros.posterior'] });

  it('elegir una parte deja solo lo que la trabaja, en el orden del servidor; sin parte, todo', () => {
    const list = [sug(banca, 'usual'), sug(burpees), sug(inclinado)];
    expect(suggestionsOfPart(list, null, 'pecho')).toEqual(list);
    expect(suggestionsOfPart(list, 'pecho.superior', 'pecho').map((x) => x.exercise.name)).toEqual(['Press inclinado']);
    expect(suggestionsOfPart(list, 'pecho.inferior', 'pecho')).toEqual([]);
  });

  it('un estiramiento sin parte de ese músculo vale para todas sus partes; con parte, solo para la suya', () => {
    expect(suggestionsOfPart([sug(puerta), sug(manos)], 'pecho.superior', 'pecho').map((x) => x.exercise.id)).toEqual(['e1', 'e2']);
    expect(suggestionsOfPart([sug(manos), sug(cruzado)], 'hombros.anterior', 'hombros').map((x) => x.exercise.id)).toEqual(['e2']);
  });

  it('una parte sin estiramiento propio enseña los del músculo entero y lo avisa; el avance dice de dónde sale', () => {
    expect(stretchesOfPart([sug(manos), sug(cruzado)], 'hombros.lateral', 'hombros')).toEqual({ list: [sug(manos), sug(cruzado)], whole: true });
    expect(stretchesOfPart([sug(manos), sug(cruzado)], 'hombros.posterior', 'hombros')).toEqual({ list: [sug(cruzado)], whole: false });
    expect(stretchesOfPart([sug(manos)], null, 'hombros').whole).toBe(false);
    expect([previewLead(sug(banca, 'usual')), previewLead(sug(banca))]).toEqual(['Lo sueles hacer', 'Prueba este']);
    expect(stretchLead({ list: [sug(manos), sug(cruzado)], whole: true }, 'hombros.lateral', 'hombros')).toContain('de otras partes');
    expect(stretchLead({ list: [sug(cruzado)], whole: false }, 'hombros.posterior', 'hombros')).toBe('Estiramientos para la parte: detrás');
    expect(stretchLead({ list: [sug({ ...cruzado, parts: [] })], whole: false }, 'hombros.posterior', 'hombros')).toBe('Estiran todo: hombros, también esta parte.');
    const neck = { ...banca, primaryMuscles: ['cuello' as const], secondsPerRep: 1 };
    expect(isNeckHold(neck)).toBe(true);
    expect(isNeckHold({ ...neck, stretch: true })).toBe(false);
    expect(defaultAmount(neck)).toMatchObject({ sets: 3, reps: 10 });
  });

  it('el motivo dice la parte que trabaja; «lo sueles hacer» manda y un estiramiento sin historial no lleva motivo', () => {
    expect(suggestionWhy(sug(inclinado), 'pecho')).toBe('Parte: superior');
    expect(suggestionWhy(sug(inclinado), 'hombros')).toBe('Parte: delante');
    expect(suggestionWhy(sug(burpees), 'pecho')).toBe(REASON_LABEL.primary);
    expect(suggestionWhy(sug(banca, 'usual'), 'pecho')).toBe(REASON_LABEL.usual);
    expect(suggestionWhy(sug(puerta), 'pecho')).toBe('');
  });

  it('un estiramiento: nombre corto en su lista, «Estiramiento» como sitio, solo en el filtro «Estirar» y 2 × 30 s de partida', () => {
    expect(shortName(puerta)).toBe('Pecho en la puerta');
    expect(shortName(ex({ id: 'e4', name: 'Estiramiento de la paloma', stretch: true }))).toBe('Paloma');
    expect(shortName(ex({ id: 'e5', name: 'Estiramiento de cuello: oreja al hombro', stretch: true }))).toBe('Cuello: oreja al hombro');
    expect(shortName(banca)).toBe('Press de banca');
    expect(placeLabel(puerta)).toBe('Estiramiento');
    const all = [banca, burpees, puerta];
    expect(filterExercises(all, { place: 'stretch' }).map((e) => e.id)).toEqual(['e1']);
    expect(filterExercises(all, { place: 'home' }).map((e) => e.id)).toEqual(['bu', 'bb']);
    expect(amountMode(puerta)).toBe('hold');
    expect(defaultAmount(puerta)).toEqual({ minutes: null, sets: 2, reps: 30, weightKg: null });
    expect(defaultAmount(puerta, { minutes: null, sets: 3, reps: 20, weightKg: null })).toMatchObject({ sets: 3, reps: 20 });
  });
});

describe('lo que un ejercicio le dedica a cada músculo y a cada parte (números de la API)', () => {
  const focus: ExerciseDTO['focus'] = [
    { muscle: 'pecho', label: 'Pecho', share: 100, level: 3, parts: [{ part: 'pecho.superior', label: 'Superior', share: 75 }, { part: 'pecho.medio', label: 'Medio', share: 17 }, { part: 'pecho.inferior', label: 'Inferior', share: 8 }] },
    { muscle: 'hombros', label: 'Hombros', share: 50, level: 2, parts: [] },
    { muscle: 'abdominales', label: 'Abdominales', share: 40, level: 1, parts: [] },
  ];
  const inclinado = ex({ id: 'i', name: 'Press inclinado', primaryMuscles: ['pecho'], secondaryMuscles: ['hombros', 'abdominales'], parts: ['pecho.superior'], focus });
  const banca = ex({ id: 'b', name: 'Press de banca', primaryMuscles: ['pecho'], parts: ['pecho.medio', 'pecho.superior'],
    focus: [{ muscle: 'pecho', label: 'Pecho', share: 100, level: 3, parts: [{ part: 'pecho.medio', label: 'Medio', share: 50 }, { part: 'pecho.superior', label: 'Superior', share: 35 }, { part: 'pecho.inferior', label: 'Inferior', share: 15 }] }] });

  it('la figura de un ejercicio se pinta con sus tres niveles, no «principal / apoyo»', () => {
    expect(exerciseLevels(inclinado)).toEqual({ pecho: 3, hombros: 2, abdominales: 1 });
    expect(exerciseLevels({ primaryMuscles: ['pecho'], secondaryMuscles: ['hombros'] })).toEqual({ pecho: 3, hombros: 1 }); // copia vieja del catálogo
  });

  it('el texto de la fila: del músculo entero o de la parte que se mira', () => {
    expect(effortOf(inclinado, 'pecho')).toEqual({ share: 100, level: 3, text: 'Lo trabaja mucho' });
    expect(effortOf(inclinado, 'hombros')).toMatchObject({ share: 50, text: 'Lo trabaja bastante' });
    expect(effortOf(inclinado, 'pecho', 'pecho.superior')).toEqual({ share: 75, level: 3, text: '75 % a esta parte' });
    expect(effortOf(inclinado, 'biceps')).toBeNull();
  });

  it('el buscador filtra por parte y pone delante lo que más le dedica; la tarjeta respeta el orden del servidor', () => {
    expect(filterExercises([banca, inclinado], { muscle: 'pecho', part: 'pecho.superior' }).map((e) => e.id)).toEqual(['i', 'b']);
    expect(filterExercises([banca, inclinado], { muscle: 'pecho', part: 'pecho.inferior' })).toEqual([]);
    const list = [{ exercise: banca, reason: 'primary' as const, last: null }, { exercise: inclinado, reason: 'primary' as const, last: null }];
    expect(suggestionsOfPart(list, 'pecho.superior', 'pecho', ['i', 'b', 'no-esta']).map((s) => s.exercise.id)).toEqual(['i', 'b']);
    expect(suggestionsOfPart(list, 'pecho.superior', 'pecho').map((s) => s.exercise.id)).toEqual(['b', 'i']);
  });
});

describe('estira lo de hoy', () => {
  const st = (id: string, primaryMuscles: ExerciseDTO['primaryMuscles'], parts: ExerciseDTO['parts'] = []) => ex({ id, name: `Estiramiento ${id}`, primaryMuscles, parts, stretch: true, secondsPerRep: 1 });
  const catalog = [ex({ id: 'fuerza', name: 'Press', primaryMuscles: ['pecho'] }), st('p-parte', ['pecho'], ['pecho.superior']), st('p', ['pecho']), st('lumbar', ['lumbares', 'gluteos']), st('g', ['gluteos'])];

  it('un estiramiento por músculo trabajado, en su orden: el del músculo entero antes que el de una parte, y nunca uno de fuerza', () => {
    expect(stretchesForDay(catalog, ['gluteos', 'pecho']).map((x) => [x.muscle, x.exercise.id])).toEqual([['gluteos', 'g'], ['pecho', 'p']]);
  });
  it('sin estiramiento para ese músculo no inventa nada; un músculo ya estirado ese día sale de la lista; como mucho cinco', () => {
    expect(stretchesForDay(catalog, ['biceps'])).toEqual([]);
    expect(stretchesForDay(catalog, ['pecho', 'gluteos'], new Set(['p'])).map((x) => x.exercise.id)).toEqual(['g']);
    const many = (['pecho', 'gluteos', 'isquios', 'gemelos', 'biceps', 'triceps'] as const).map((m) => st(m, [m]));
    expect(stretchesForDay(many, ['pecho', 'gluteos', 'isquios', 'gemelos', 'biceps', 'triceps'])).toHaveLength(5);
  });
  it('se apunta con 2 × 30 s', () => { expect(STRETCH_AMOUNT).toEqual({ minutes: null, sets: 2, reps: 30, weightKg: null }); });
});

describe('calentamientos y «antes y después»', () => {
  const st = (id: string, primaryMuscles: ExerciseDTO['primaryMuscles'], parts: ExerciseDTO['parts'] = [], warmup = false) =>
    ex({ id, name: `${warmup ? 'Calentamiento' : 'Estiramiento'} de ${id}`, primaryMuscles, parts, stretch: true, warmup, secondsPerRep: 1 });
  const catalog = [st('w-pecho', ['pecho'], [], true), st('s-medio', ['pecho'], ['pecho.medio']), st('s-sup', ['pecho'], ['pecho.superior']), st('s-hombro', ['hombros'])];

  it('a un ejercicio le toca el calentamiento de su músculo principal y el estiramiento de la parte que más trabaja', () => {
    const inclinado = ex({ id: 'pi', name: 'Press inclinado', primaryMuscles: ['pecho', 'hombros'], parts: ['pecho.superior'] });
    expect(aroundExercise(catalog, inclinado)).toMatchObject({ warmup: { id: 'w-pecho' }, stretch: { id: 's-sup' } });
    expect(aroundExercise(catalog, ex({ id: 'c', name: 'Curl', primaryMuscles: ['biceps'] }))).toEqual({ warmup: null, stretch: null });
    expect(aroundExercise(catalog, catalog[1]!)).toEqual({ warmup: null, stretch: null }); // un estiramiento no lleva los suyos
  });
  it('un calentamiento no es un estiramiento del día, se llama «Calentamiento» y se apunta con 1 × 30 s', () => {
    expect(stretchesForDay(catalog, ['pecho']).map((x) => x.exercise.id)).toEqual(['s-medio']);
    expect(placeLabel(catalog[0]!)).toBe('Calentamiento');
    expect(shortName(catalog[0]!)).toBe('W-pecho');
    expect(defaultAmount(catalog[0]!, null)).toEqual(WARMUP_AMOUNT);
  });
});

describe('dónde trabaja un ejercicio', () => {
  const focus = (parts: { part: 'pecho.superior' | 'pecho.medio'; share: number }[]) => [{ muscle: 'pecho' as const, label: 'Pecho', share: 100, level: 3 as const, parts: parts.map((p) => ({ ...p, label: p.part })) }];
  it('dice el músculo principal y la parte que más se lleva; si ninguna destaca, solo el músculo', () => {
    expect(mainWork({ focus: focus([{ part: 'pecho.superior', share: 65 }, { part: 'pecho.medio', share: 23 }]) })).toEqual({ muscle: 'pecho', part: 'pecho.superior', text: 'Pecho, sobre todo la parte superior (65 %)' });
    expect(mainWork({ focus: focus([{ part: 'pecho.medio', share: 40 }, { part: 'pecho.superior', share: 35 }]) })).toMatchObject({ part: null, text: 'Pecho' });
    expect(mainWork({ focus: [] })).toBeNull();
  });
});
