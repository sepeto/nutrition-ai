# database/ — esquema y acceso a PostgreSQL

- `prisma/schema.prisma` — el modelo de datos. Cada tabla lleva un comentario con su propósito.
- `prisma/migrations/` — historial de cambios. No se editan migraciones ya aplicadas.
- `prisma/seed.ts` — usuario inicial, objetivos, catálogo base de alimentos y de ejercicios (`prisma/exercises.ts`: ~196
  ejercicios con MET orientativo del Compendium of Physical Activities 2011 y sus músculos). Se puede relanzar: no pisa
  lo que ya no sea `CATALOG`. En producción la relanza cada despliegue.
  Cada alimento base lleva también su calidad a mano (`QUALITY`: NOVA, etiquetas, plantas y seis micronutrientes de
  tablas, `null` si no hay valor fiable); en los ya corregidos solo rellena lo que esté a null y etiqueta si nadie lo
  ha revisado. `npm run db:seed` y después `npm run catalogo:etiquetas` los lanza ya el despliegue (`infrastructure/prod/deploy.sh`),
  en ese orden; en local, a mano tras cambiar la semilla.
- `scripts/reset-data.ts` — vacía los datos de uso y conserva usuario y catálogo.
- `src/index.ts` — exporta el cliente `prisma` (transacciones: hasta 10 s para conseguir conexión y 15 s para terminar).
  Solo `services/` (y los tests) deberían importarlo.

## Tablas por grupo

- **Usuario:** `User` (email, hash de contraseña, `isAdmin`), `Session`, `UserProfile` (ficha), `UserGoal`, `UserPreference`, `WeightLog`
- **Comidas:** `Meal`, `MealItem`, `FoodCatalog` (macros, extras, etiqueta de envasado y calidad: `tags`, `plants`, `tagsReviewed`,
  `alcoholVol` y micronutrientes `iron100`…`magnesium100`), `MealCorrection`, `DailySummary`
- **Ejercicio:** `ExerciseCatalog` (MET, músculos principales y de apoyo), `Workout` (sesión hecha; `bodyWeightKg` es el
  peso con el que se calcularon sus kcal) + `WorkoutEntry` (minutos o series × reps, `kcal` guardada), `Routine` (una por
  usuario) + `RoutineItem` (día de la semana 1-7 = lunes-domingo)
- **Aprendizaje:** `LearningRecord` (`scope`: FOOD compartida / PERSONAL)
- **Chat y agentes:** `ChatMessage`, `AgentRun`, `JudgeVerdict`, `TraceStep` (pasos del mapa del turno), `AppSetting`

## Cambiar el esquema

1. Edita `schema.prisma`.
2. `npm run db:migrate` (pide un nombre para la migración y regenera el cliente). Si la migración se escribe a mano:
   `cd database && npx dotenv -e ../.env -- prisma migrate deploy && npx prisma generate`.
3. Ajusta el DTO en `shared/` y el servicio que lo usa.

PostgreSQL corre en Docker en el puerto **5544** (no el 5432, que suele estar ocupado). La conexión es
`DATABASE_URL` en `.env`; cambiar de proveedor es cambiar esa variable.

## Salud y avisos (migración `salud_y_avisos`)

`SupplementLog` (una fila por usuario, día y suplemento), `SleepLog` (una por usuario y día en que se levanta),
`PushSubscription` (un dispositivo = un `endpoint` único), `ReminderSent` (un aviso de cada tipo por usuario y día) y
`UserProfile.reminders` (JSON con las horas; `null` = las de fábrica).

## Partes y estiramientos (migración `partes_y_estiramientos`)

`ExerciseCatalog.parts` (ids de `MUSCLE_PARTS`) y `ExerciseCatalog.stretch`. La semilla (~196 ejercicios, con estiramientos y calentamientos) los
escribe: en `exercises.ts` las partes son el último argumento de `s(...)` y los estiramientos se declaran con `st(...)`.
- En `exercises.ts` el ORDEN de los músculos de cada ejercicio importa: el primero es el que más trabaja (de ahí sale el reparto que pinta la web).
- Migración `como_se_hace`: columna `ExerciseCatalog.howTo` (pasos de «cómo se hace»). Cada `st(...)` lleva los suyos como último argumento; hay test que exige un estiramiento por músculo y de dos a cuatro pasos en cada uno.
- Migración `calentamientos`: columna `ExerciseCatalog.warmup`. Los calentamientos se declaran con `wu(...)` y se guardan con `stretch` = true (no suman carga). Tests: un calentamiento por músculo y un estiramiento por cada parte de cada músculo.
- `prisma/exerciseHowTo.ts`: «cómo se hace» (tres pasos) de los ejercicios de fuerza de pecho, hombros, glúteos, abdominales y trapecio, por nombre; `exercises.ts` los une. Test: cada parte de esos músculos tiene al menos tres ejercicios propios (alguno sin material y alguno con) y todos tienen pasos o animación.
- Cobertura (test): cada músculo y cada parte tiene tres o más ejercicios de fuerza propios, en casa y con material, y todo ejercicio de fuerza tiene pasos (`exerciseHowTo.ts`) o animación. Al añadir uno de fuerza, añade sus tres pasos (≤ 140 caracteres cada uno).
- `prisma/exerciseSupportParts.ts`: partes que trabaja cada ejercicio en los músculos que su línea no detalla (casi siempre los de apoyo); `exercises.ts` las añade detrás de las suyas. Test: todo ejercicio (también el cardio) tiene pasos o animación y dice la parte de cada músculo principal que tenga partes.
- Todo ejercicio del catálogo necesita animación: al añadir uno, su nombre va también en `ANIMATION_BY_NAME` (`shared/src/exercise.ts`); si no, falla el test de `apps/web/tests/moveFrames.test.ts`.
- Migración `vigencia_rutina`: `Routine.endsOn` (último día en que vale, AAAA-MM-DD; null = sin fecha de fin).
