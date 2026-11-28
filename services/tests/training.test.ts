// Cálculo PURO de lo nuevo de entrenamiento y avisos (sin base de datos): fechas de cada periodo, zona y niveles
// escalados a su duración, proteína según se entrene fuerza, progreso por ejercicio y qué avisos tocan a cada hora.
import { describe, expect, it } from 'vitest';
import { DEFAULT_REMINDERS, type WorkoutDTO } from '@nutrition/shared';
import { exercise, profile, reminders, training } from '../src/index';

describe('periodo de la carga por músculo', () => {
  it('7 y 30 días hacia atrás, con el periodo anterior pegado', () => {
    expect(exercise.periodRange('7d', '2026-11-28')).toEqual({ from: '2026-11-22', to: '2026-11-28', previousFrom: '2026-11-15', previousTo: '2026-11-21' });
    expect(exercise.periodRange('30d', '2026-11-28')).toEqual({ from: '2026-10-30', to: '2026-11-28', previousFrom: '2026-09-30', previousTo: '2026-10-29' });
  });

  it('semana natural: del lunes a hoy, frente a la semana pasada entera', () => {
    expect(exercise.periodRange('week', '2026-11-28')).toEqual({ from: '2026-11-23', to: '2026-11-28', previousFrom: '2026-11-16', previousTo: '2026-11-22' }); // sábado
    expect(exercise.periodRange('week', '2026-11-23').from).toBe('2026-11-23'); // lunes: empieza hoy
    expect(exercise.periodRange('week', '2026-11-29').from).toBe('2026-11-23'); // domingo: la semana acaba hoy
  });

  it('mes natural: del día 1 a hoy, frente al mes pasado entero (también en enero)', () => {
    expect(exercise.periodRange('month', '2026-11-28')).toEqual({ from: '2026-11-01', to: '2026-11-28', previousFrom: '2026-10-01', previousTo: '2026-10-31' });
    expect(exercise.periodRange('month', '2027-01-05')).toMatchObject({ previousFrom: '2026-12-01', previousTo: '2026-12-31' });
  });

  it('la zona orientativa crece con el periodo y nunca baja de la de una semana', () => {
    expect(exercise.setsReferenceFor(7)).toEqual({ min: 10, max: 20 });
    expect(exercise.setsReferenceFor(3)).toEqual({ min: 10, max: 20 }); // semana natural a medias
    expect(exercise.setsReferenceFor(28)).toEqual({ min: 40, max: 80 });
  });

  it('en 28 días, 10 series ya no son «muy trabajado»; se comparan con el periodo anterior', () => {
    const chest = { kind: 'STRENGTH' as const, primaryMuscles: ['pecho'], secondaryMuscles: [], minutes: null, sets: 10, kcal: 50 };
    const week = exercise.weeklySummary([chest], 1, '2026-11-22', '2026-11-28');
    expect(week).toMatchObject({ days: 7, period: '7d' });
    expect(week.levels.pecho).toBe(3);
    const month = exercise.weeklySummary([chest], 1, '2026-11-01', '2026-11-28', { period: 'month', previous: [{ ...chest, sets: 4 }] });
    expect(month.levels.pecho).toBe(1); // umbrales ×4: 20 y 40
    expect(month.setsReference).toEqual({ min: 40, max: 80 });
    expect(month.previousSets.pecho).toBe(4);
    expect(month.previousSets.gemelos).toBe(0);
  });
});

describe('proteína según el entrenamiento', () => {
  const base = { weightKg: 80, heightCm: 180, age: 35, sex: 'MALE' as const, activityLevel: 'LIGHT' as const, goalType: 'MAINTAIN' as const };

  it('sin fuerza regular se queda como estaba; con 2 días por semana sube 0,2 g por kilo', () => {
    expect(profile.proteinPerKg('MAINTAIN', 0)).toBe(1.6);
    expect(profile.proteinPerKg('MAINTAIN', 1.5)).toBe(1.6);
    expect(profile.proteinPerKg('MAINTAIN', 2)).toBe(1.8);
    expect(profile.proteinPerKg('GAIN', 3)).toBe(2);
    expect(profile.proteinPerKg('LOSE', 3)).toBe(2.2); // tope del rango habitual
  });

  it('el objetivo sugerido lo aplica y lo explica; las kcal no cambian', () => {
    const rest = profile.computeSuggestedGoal(base);
    const lifting = profile.computeSuggestedGoal({ ...base, strengthDaysPerWeek: 3 });
    expect(rest).toMatchObject({ proteinPerKg: 1.6, strengthTraining: false });
    expect(rest.goal!.proteinG).toBe(128);
    expect(lifting).toMatchObject({ proteinPerKg: 1.8, strengthTraining: true });
    expect(lifting.goal!.proteinG).toBe(144);
    expect(lifting.goal!.kcal).toBe(rest.goal!.kcal);
    expect(lifting.explanation).toContain('entrenas fuerza');
    expect(rest.explanation).not.toContain('entrenas fuerza');
  });
});

describe('progreso por ejercicio', () => {
  const ex = (id: string) => ({ id, name: `Ejercicio ${id}` }) as WorkoutDTO['entries'][number]['exercise'];
  const session = (date: string, entries: { id: string; sets: number | null; reps: number | null; weightKg?: number | null; minutes?: number }[]) => ({
    localDate: date, entries: entries.map((e) => ({ id: `${date}-${e.id}`, exercise: ex(e.id), sets: e.sets, reps: e.reps, weightKg: e.weightKg ?? null, minutes: e.minutes ?? null, kcal: 0 })),
  }) as unknown as WorkoutDTO;

  it('más carga sube; misma carga con más repeticiones sube; menos baja; una sola sesión es nueva', () => {
    const p = { date: 'a', sets: 3, reps: 10, weightKg: 40 };
    expect(training.trendOf({ ...p, weightKg: 42.5 }, p)).toBe('up');
    expect(training.trendOf({ ...p, reps: 12 }, p)).toBe('up');
    expect(training.trendOf({ ...p, sets: 2 }, p)).toBe('down');
    expect(training.trendOf({ ...p, weightKg: 35, reps: 15 }, p)).toBe('down'); // manda la carga
    expect(training.trendOf(p, p)).toBe('same');
    expect(training.trendOf(p, null)).toBe('new');
  });

  it('compara la última sesión con la anterior, aunque la anterior sea de antes del periodo, y ignora el cardio', () => {
    const list = training.exerciseProgress([
      session('2026-11-10', [{ id: 'press', sets: 3, reps: 10, weightKg: 40 }]),
      session('2026-11-24', [{ id: 'press', sets: 3, reps: 10, weightKg: 40 }, { id: 'press', sets: 1, reps: 8, weightKg: 45 }, { id: 'correr', sets: null, reps: null, minutes: 30 }]),
      session('2026-11-26', [{ id: 'curl', sets: 3, reps: 12 }]),
      session('2026-11-01', [{ id: 'viejo', sets: 3, reps: 12 }]),
    ], '2026-11-22');
    expect(list.map((x) => x.exercise)).toEqual(['Ejercicio curl', 'Ejercicio press']);
    expect(list[1]).toMatchObject({ trend: 'up', sessions: 1, last: { weightKg: 45, date: '2026-11-24' }, previous: { weightKg: 40, date: '2026-11-10' } }); // la mejor entrada del día
    expect(list[0]).toMatchObject({ trend: 'new', previous: null });
  });

  it('un estiramiento no es progreso de fuerza', () => {
    const stretch = { localDate: '2026-11-24', entries: [{ id: 'e1', exercise: { id: 'estirar', name: 'Estiramiento', stretch: true }, sets: 2, reps: 30, weightKg: null, minutes: null, kcal: 0 }] } as unknown as WorkoutDTO;
    expect(training.exerciseProgress([stretch, session('2026-11-24', [{ id: 'curl', sets: 3, reps: 12 }])], '2026-11-22').map((x) => x.exercise)).toEqual(['Ejercicio curl']);
  });

  it('la zona de un músculo', () => {
    const ref = { min: 10, max: 20 };
    expect([0, 4, 10, 20, 21].map((s) => training.zoneOf(s, ref))).toEqual(['none', 'below', 'in', 'in', 'above']);
  });
});

describe('avisos', () => {
  const at = (h: number, m = 0) => h * 60 + m;
  const input = (over: Partial<reminders.ReminderInput>): reminders.ReminderInput => ({ settings: DEFAULT_REMINDERS, nowMinutes: at(9), meals: [], eatenKcal: 0, goalKcal: 2000, sent: new Set(), ...over });

  it('las horas de madrugada pertenecen al día nutricional anterior', () => {
    expect(reminders.toNutritionMinutes('12:00')).toBe(720);
    expect(reminders.toNutritionMinutes('23:00')).toBe(1380);
    expect(reminders.toNutritionMinutes('01:30')).toBe(1530);
  });

  it('a las 12 sin desayuno avisa; antes no, y con algo comido por la mañana tampoco', () => {
    expect(reminders.dueReminders(input({ nowMinutes: at(11, 55) }))).toEqual([]);
    expect(reminders.dueReminders(input({ nowMinutes: at(12) }))).toEqual(['breakfast']);
    expect(reminders.dueReminders(input({ nowMinutes: at(12, 5), meals: [{ type: 'SNACK', localMinutes: at(10) }] }))).toEqual([]);
    expect(reminders.dueReminders(input({ nowMinutes: at(12, 5), meals: [{ type: 'BREAKFAST', localMinutes: at(8) }] }))).toEqual([]);
  });

  it('comida a las 17 y cena a las 23: cuenta el tipo o haber comido en su franja', () => {
    const breakfast = { type: 'BREAKFAST', localMinutes: at(8) };
    expect(reminders.dueReminders(input({ nowMinutes: at(17), meals: [breakfast] }))).toEqual(['lunch']);
    expect(reminders.dueReminders(input({ nowMinutes: at(17), meals: [breakfast, { type: 'SNACK', localMinutes: at(14) }] }))).toEqual([]);
    expect(reminders.dueReminders(input({ nowMinutes: at(23), meals: [breakfast, { type: 'LUNCH', localMinutes: at(14) }] }))).toEqual(['dinner']);
    expect(reminders.dueReminders(input({ nowMinutes: at(23), meals: [breakfast, { type: 'LUNCH', localMinutes: at(14) }, { type: 'OTHER', localMinutes: at(21) }] }))).toEqual([]);
  });

  it('no repite, no avisa pasadas 3 horas y respeta lo apagado', () => {
    expect(reminders.dueReminders(input({ nowMinutes: at(12, 30), sent: new Set(['breakfast']) }))).toEqual([]);
    expect(reminders.dueReminders(input({ nowMinutes: at(15) }))).toEqual([]); // el servidor estuvo parado: ya no viene a cuento
    expect(reminders.dueReminders(input({ nowMinutes: at(12), settings: { ...DEFAULT_REMINDERS, breakfast: null } }))).toEqual([]);
    expect(reminders.dueReminders(input({ nowMinutes: at(13, 10), settings: { ...DEFAULT_REMINDERS, breakfast: '13:00' } }))).toEqual(['breakfast']);
  });

  it('objetivo superado: una vez, solo al pasarlo y solo si está encendido', () => {
    const meals = [{ type: 'LUNCH', localMinutes: at(14) }];
    expect(reminders.dueReminders(input({ nowMinutes: at(15), meals, eatenKcal: 2000 }))).toEqual([]);
    expect(reminders.dueReminders(input({ nowMinutes: at(15), meals, eatenKcal: 2101 }))).toEqual(['overGoal']);
    expect(reminders.dueReminders(input({ nowMinutes: at(15), meals, eatenKcal: 2101, sent: new Set(['overGoal']) }))).toEqual([]);
    expect(reminders.dueReminders(input({ nowMinutes: at(15), meals, eatenKcal: 2101, settings: { ...DEFAULT_REMINDERS, overGoal: false } }))).toEqual([]);
    expect(reminders.reminderPayload('overGoal', { eatenKcal: 2101, goalKcal: 2000 }).body).toContain('101 por encima');
  });
});
