# shared/ — el contrato entre capas

Tipos y esquemas sin lógica ni dependencias de Node: los importan el backend y también el navegador.

- `dto.ts` — lo que viaja entre API y web (`MealDTO`, `DayDTO`, `UsualMealDTO`, `ChatStreamEvent`, `AgentRunDTO`…).
- `exercise.ts` — ejercicio: lista cerrada de músculos (`MUSCLES`, `MUSCLE_LABEL`) y sus DTO (`ExerciseDTO`, `WorkoutDTO`,
  `RoutineDTO`, `RoutineTodayDTO`, `ExerciseDayDTO`, `WeeklyExerciseDTO`, `EnergyDTO`, `ExercisePreviewDTO`,
  `RecentExerciseDTO`, `MuscleFocusDTO`: lo que se enseña al tocar un músculo). Carga por músculo: `MuscleLevels = Partial<Record<MuscleId, 0 | 1 | 2 | 3>>` (`levels` en día, semana
  y vista previa) y `MuscleLoadDTO`. `MOVE_ANIMATIONS` / `animationFor(nombre)` asocian un ejercicio del catálogo con su
  animación (`ExerciseDTO.animation`). Todo el catálogo tiene la suya (test en `apps/web/tests/moveFrames.test.ts`): al
  añadir un ejercicio, apúntalo en `ANIMATION_BY_NAME` a un movimiento que exista o crea uno (`apps/web/lib/moves*.ts`).
  Entradas en `inputs.ts`: `CatalogEntryInputSchema`, `ExercisePreviewInputSchema` (`workoutId` opcional), `ManualWorkoutInputSchema`.
  Topes gruesos de cantidad en `AMOUNT_LIMITS` (480 min, 30 series, 300 reps); el fino por duración está en `services/exercise.ts`.
  `DateSchema` comprueba además que la fecha existe (`isRealDate`).
- `quality.ts` — calidad de la dieta: lista cerrada de etiquetas (`FOOD_TAGS`), micronutrientes (`MICRO_KEYS`, con su
  referencia UE `MICRO_REFERENCE`, nombre y unidad) y `WeeklyQualityDTO`. Cada indicador es `Covered`: `coverage` y
  `atLeast` (la cifra es un mínimo y se pinta «≥»).
- `inputs.ts` — esquemas zod de entrada. Los usan a la vez las rutas HTTP y las herramientas de los agentes.
- `models.ts` — agentes, modelos seleccionables con su precio, y la configuración de modelos y jueces.

## Reglas

- Nada de `node:*`, Prisma ni acceso a red: este paquete se compila dentro de la web.
- Cambiar un DTO es cambiar un contrato: revisa quién lo produce (`services/`) y quién lo pinta (`apps/web`).
- Al añadir un modelo de Claude, añádelo a `MODELS` con su precio: de ahí salen el desplegable y el coste por agente.
- `DayDTO.goal` es el objetivo BASE guardado; `DayDTO.goalAdjusted` es el del día (kcal + mitad del ejercicio) y es el que
  se pinta como objetivo de kcal. `ACTIVITY_LABEL` describe el nivel de actividad como día a día sin deporte.

## Salud, avisos y periodos (`src/wellbeing.ts`)

Suplementos (`SUPPLEMENTS`, lista cerrada), sueño, configuración de avisos (`ReminderSettings`, `DEFAULT_REMINDERS`),
suscripción push, periodos de carga (`LOAD_PERIODS`) y el resumen de entrenamiento del coach (`TrainingSummaryDTO`).
`WeeklyExerciseDTO` lleva `period`, `days` y `previousSets`; `SuggestedGoalDTO`, `proteinPerKg` y `strengthTraining`.

## Partes del músculo y estiramientos

`MUSCLES` son 14 (el último, `cuello`). `MUSCLE_PARTS` / `MusclePartId` / `MUSCLE_PART_LABEL` / `partsOf` /
`muscleOfPart`: partes de pecho, hombros, glúteos y cuello. `ExerciseDTO.parts` (vacío = el músculo entero) y
`ExerciseDTO.stretch` (estiramiento: suma kcal, no carga). `MuscleFocusDTO` trae `parts` (series de 7 días por
parte) y `stretches` aparte de `suggestions`.
- `ExerciseDTO.focus` (`ExerciseFocusDTO`): esfuerzo relativo por músculo y reparto por partes; `ExercisePreviewDTO.focus`; `MuscleFocusDTO.partOrder`.

## Asistente de rutinas (`src/routinePlan.ts`)

Respuestas de la entrevista (`RoutinePlanInputSchema`: objetivo, sitio, nivel, minutos, días y hasta tres músculos a
reforzar; etiquetas `PLAN_*_LABEL`) y la propuesta (`RoutinePlanDTO`: días con sus ejercicios y alternativas, resumen de
la semana y notas). `RoutineDTO` y `RoutineTodayDTO` llevan `endsOn` y `expired`; `RoutineInputSchema` admite `weeks`.
