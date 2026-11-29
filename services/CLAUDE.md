# services/ — lógica determinista

Aquí está todo lo que **no** es LLM: guardar, corregir, calcular y agregar. Lo usan por igual la API
(dashboard) y las herramientas de los agentes, así que una corrección hecha desde el chat y otra desde el
dashboard pasan por la misma función.

| Fichero | Responsabilidad |
|---|---|
| `nutrition.ts` | Cálculo puro: macros por gramos, sumas, reparto de kcal por macro, línea temporal, y extras (fibra, azúcares, saturadas, sal) con su cobertura |
| `meals.ts` | Registrar y corregir comidas. Cada escritura es una transacción que guarda la corrección y recalcula el día |
| `usual.ts` | «Lo de siempre», sin tabla propia: comidas habituales (mismos alimentos ≥ 2 veces en 60 días), `repeatMeal` (copia con `logMealResult`, origen `REPEAT`, idempotente; su `created` es el de la escritura real) y ración habitual (mediana de gramos en 90 días, ≥ 3 registros) |
| `summaries.ts` | Día completo (comidas + ejercicio + objetivo del día ajustado + balance de energía), rangos y medias (`DailySummary` es una caché recalculable) |
| `exercise.ts` | Cálculo puro de ejercicio: kcal netas por fórmula fija ((MET − 1) × kg × horas; en series, tiempo activo + descansos a MET 2), músculos, reparto semanal (1 por serie al principal, 0,5 al de apoyo), objetivo del día (+50 % del ejercicio, `EXERCISE_GOAL_SHARE`) y topes de duración equivalente (`assertEntryDuration` ≤ 8 h por ejercicio, `assertSessionDuration` ≤ 12 h por sesión) |
| `workouts.ts` | Catálogo de ejercicios (búsqueda, alta estimada con MET acotado 1,5-16) y sesiones: `logWorkout` (idempotente, kcal al guardar con el último peso o 70 kg supuestos), corregir entrada, borrar (marca), resumen del día y de la semana |
| `routines.ts` | Rutina semanal (una por usuario, se guarda entera), lo que toca hoy con lo ya hecho y `confirmRoutineToday` (sesión `ROUTINE`, idempotente por día, sin LLM) |
| `catalog.ts` | Búsqueda de alimentos: catálogo propio → Open Food Facts → estimación. De OFF guarda también extras, ingredientes, alérgenos, NOVA y micronutrientes (`offLabel`; `offMicros` convierte de gramos a mg/µg); `npm run catalogo:off` rellena los ya importados |
| `foodTags.ts` | Etiquetado puro por palabras clave del nombre: etiquetas de calidad (`FOOD_TAGS`), plantas que lleva y si se reconoce (`tagsReviewed`). Conservador: un derivado no es la planta (tampoco un refresco de marca), en un plato manda el ingrediente principal, «integral» solo cuenta junto a un cereal, y el alcohol o el fermentado que es ingrediente de un elaborado no cuenta («salsa de vino», «helado de yogur»). `qualityColumns` se aplica al crear cualquier alimento |
| `quality.ts` | Calidad de la semana (`weeklyQuality` puro + `getWeekQuality`): plantas distintas, fermentados, fruta y verdura, legumbres, pescado azul, % de kcal NOVA 4, unidades de alcohol y media diaria de 6 micronutrientes frente a la referencia UE, cada uno con su cobertura. `tagCatalog` es lo que lanza `npm run catalogo:etiquetas` (con `redo` / `--rehacer` repasa también lo ya revisado, menos el catálogo base) |
| `foods.ts` | Mantenimiento del catálogo por el usuario: alta, corrección (recalcula el histórico) y fusión de duplicados |
| `steps.ts` | Mapa del turno: guarda pasos (`TraceStep`), los arma con notas de jueces y un paso «resto» que cuadra con el coste real; reconstruye turnos antiguos desde `AgentRun` |
| `usage.ts` | Gasto en la API: tokens y dinero por día/hora, modelo, agente y turno (sale de `AgentRun`) |
| `users.ts` | Usuario, objetivos, preferencias, peso |
| `profile.ts` | Ficha (altura, edad, sexo, actividad, meta, restricciones, notas), objetivo sugerido (Mifflin-St Jeor, proteína por kilo de peso; cálculo puro) y balance de energía del día (`computeEnergy`). El nivel de actividad cuenta solo el día a día, sin deporte |
| `auth.ts` | Cuentas, contraseñas (scrypt) y sesiones. Lo usa la API y el script `scripts/users.ts` (`npm run user`) |
| `learning.ts` | Correcciones pendientes, propuestas de regla y su validación. `FOOD` → `.md` común; `PERSONAL` → solo BD |
| `settings.ts` | Configuración de modelos |
| `chat.ts` / `runs.ts` | Historial del chat · ejecuciones de agentes, veredictos y eficacia |
| `storage.ts` | `ImageStorage`: interfaz de almacenamiento de fotos (hoy disco local) |
| `speech.ts` | `SpeechToText`: notas de voz → texto (Parakeet v3 con sherpa-onnx en CPU, ffmpeg para el formato). `STT_DRIVER=sherpa\|mock\|off`. Antes del modelo: audio casi mudo → vacío; después: muletillas o inglés → vacío (`reason`). Mide si llegó en calidad de llamada (`narrowband`). Prueba: `npm run stt -- nota.webm` |
| `events.ts` | Bus en memoria: cada escritura emite un cambio que la API reenvía a la web |
| `time.ts` | Fechas en la zona horaria del usuario |
| `portions.ts` | Frenos de cantidades: reglas fijas (verdura >350 g, grasa >40 g, ración >450 g, plato >900 g) que `log_meal` devuelve como avisos |

## Reglas

- Ningún `import` de `@anthropic-ai/*` ni de `harness`.
- Toda escritura emite `emitChange(...)`: es lo que mantiene chat y dashboard sincronizados.
- Nunca se pisa una estimación: `gramsEstimated` se conserva y la corrección va a `gramsConfirmed` +
  una fila en `MealCorrection`. De esas filas aprende el agente de memoria.
- Borrar una comida o una sesión de ejercicio es marcarla (`deletedAt`), no eliminarla.
- Las kcal de ejercicio son NETAS (por encima del reposo) y se guardan en la entrada al registrar; corregir recalcula con
  el peso con el que se registró la sesión. La carga levantada (`weightKg`) no entra en la fórmula. Única excepción:
  `users.logWeight` recalcula las sesiones de ese mismo día guardadas con el peso supuesto (`recalcAssumedWorkouts`).
- `logMeal` y `logWorkout` son idempotentes por `clientRequestId`, también con llamadas gemelas A LA VEZ: la que choca con
  la clave única (P2002) devuelve la ya creada. `logMealResult` / `logWorkoutResult` dicen además si esa llamada creó
  (`created`): de ahí sale que los mensajes del chat de «lo de siempre» y de la rutina se guarden una sola vez.
- Las escrituras sobre una sesión de ejercicio (añadir, corregir o quitar una entrada) leen y escriben dentro de una
  transacción con la fila de la sesión bloqueada (`SELECT … FOR UPDATE`, `lockedWorkout`): dos a la vez no se pisan ni
  dejan la sesión vacía. Y ninguna lectura devuelve una sesión sin entradas (`ALIVE`).
- Errores de negocio: `NotFoundError` (404), `RangeError` (400, validación con mensaje para la persona) y
  `ConflictError` (409).
- Las funciones devuelven DTO de `shared`, no filas de Prisma.
- Todas las funciones reciben `userId`; quién es lo decide la sesión en la API. `users.getDefaultUser()` existe
  solo para scripts de consola (smoke, eval), nunca para HTTP.

Tests: `tests/nutrition.test.ts`, `tests/exercise.test.ts` y `tests/quality.test.ts` (puros), `tests/quality.integration.test.ts` y `tests/meals.integration.test.ts`,
`tests/usual.integration.test.ts`, `tests/workouts.integration.test.ts` y `tests/carreras.integration.test.ts` (llamadas simultáneas de verdad, topes y fechas) (PostgreSQL real).

## Ejercicio apuntado desde la web

- `exercise.ts`: `muscleLoads(entries, 'day' | 'week')` y `levelsOf` dan la carga por músculo y su NIVEL 0-3 (`LOAD_LEVELS`:
  día 3 / 6, semana 5 / 10 series equivalentes; solo para el color, 10 min de cardio cuentan como una serie,
  `CARDIO_MINUTES_PER_SET`). La web no decide el nivel.
- `workouts.ts`: `previewWorkout` (sin guardar; con `workoutId` usa el peso de esa sesión), `assertPerformedAt` (la hora que da
  un agente: nunca futura, como mucho 6 días atrás), `restoreWorkout` (409 si es una rutina y ese día ya hay otra viva), `logManualWorkout` (fecha de hoy a `MANUAL_BACKDATE_DAYS` atrás, nunca
  futura; idempotencia con prefijo `manual:<usuario>:`), `addWorkoutEntry`, `deleteWorkoutEntry` (la última marca la sesión
  como borrada), `restoreWorkout` y `recentExercises` (90 días, sin tabla nueva). Desde la web no se crean ejercicios fuera
  del catálogo: eso sigue siendo del chat.
- `routines.ts`: `deleteRoutine`.

## Salud, avisos y entrenamiento

- `wellbeing.ts` — suplementos y sueño (nunca en el futuro ni más de 30 días atrás; emite `wellbeing`).
- `training.ts` — resumen para el coach: series por músculo y zona, progreso por ejercicio (`trendOf`: manda la carga,
  luego series × repeticiones), proteína en días de fuerza, creatina, sueño y peso.
- `push.ts` — `PushSender` (interfaz; `createPushSender` con VAPID o `disabledPushSender`), suscripciones y `sendToUser`
  (borra las suscripciones que el navegador da por muertas, 404/410).
- `reminders.ts` — `dueReminders` (puro) y `runReminders` (una pasada; `onlyUserIds` es para los tests).
- `exercise.ts` — `periodRange`, `periodWeeks`, `setsReferenceFor`; `weeklySummary` y `muscleLoads` escalan por semanas.
- `profile.ts` — `proteinPerKg` y `strengthDaysPerWeek` (+0,2 g/kg con fuerza 2 o más días por semana en 14 días).

Tests: `tests/training.test.ts` (puro) y `tests/wellbeing.integration.test.ts`.

## Del músculo a sus ejercicios

- `exercise.ts` — `rankForMuscle` (puro): los ejercicios que tienen el músculo de principal, ordenados por lo que la persona
  ya hace, el material que usa y si tienen animación. `workouts.ts` — `muscleFocus` le da el historial (90 días) y añade
  cuándo se trabajó el músculo por última vez. Ver `docs/DECISIONES.md` («Del músculo tocado a sus mejores ejercicios»).

## Partes y estiramientos

- `exercise.ts` — `partLoads` (series por parte: 1 de principal, 0,5 de apoyo; el ejercicio sin parte no suma a
  ninguna) y `cleanParts`. Un estiramiento (`stretch`) se salta en `muscleLoads`, `musclesWorked` y `partLoads`.
- `workouts.ts` — `muscleFocus` devuelve las partes (7 días) y los estiramientos aparte; «última vez» los ignora.
- `profile.ts` y `training.ts` — un día solo de estiramientos no es día de fuerza ni progreso.
- `exercise.ts` — `exerciseFocus` (cuánto trabaja cada músculo en un ejercicio, por el ORDEN en que están guardados, y su reparto por
  partes con `partSplit`), `focusLevels`, `orderForPart`, `coverParts`, `strengthFirst`. Es el reparto del esfuerzo; la carga por series no cambia.

## Asistente de rutinas y vigencia

- `routinePlanner.ts` — `planRoutine` (puro, sin modelo): de las respuestas de la entrevista a una semana propuesta
  (`RoutinePlanDTO`) con ejercicios del catálogo, sus alternativas, kcal, niveles por día y por semana y notas.
  `rankForPlan` ordena los candidatos de un músculo; `STAPLES` y `HARD` son listas por NOMBRE del catálogo (hay test: al
  renombrar un ejercicio de la semilla, revisarlas). El músculo que más trabaja sale de `focus`, no de `primaryMuscles`
  (que llega reordenado).
- `routines.ts` — `proposeRoutine` (catálogo + lo que la persona ya hace + su peso; no guarda), `routineEndDate` y la
  vigencia: `setRoutine` admite `weeks` (undefined conserva, null quita) y una rutina con `endsOn` pasado está `expired`:
  `routineToday` no devuelve ejercicios y `confirmRoutineToday` la rechaza.
- Tests: `tests/routinePlanner.test.ts` (puro, con la semilla) y `tests/routinePlan.integration.test.ts`.
