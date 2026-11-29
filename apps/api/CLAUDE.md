# apps/api/ — backend HTTP (Fastify)

Capa fina: valida la entrada, llama a `services/` o al `harness/` y devuelve DTO. Aquí no hay lógica de negocio.

- `src/server.ts` — arranque. Escucha solo en `127.0.0.1:4200`; a la red sale la web, que hace de proxy.
- `src/app.ts` — construye la app (errores, logs, fotos). Los tests la usan con `inject`, sin abrir puerto.
- `src/routes/dashboard.ts` — día, rango, peso, objetivos y correcciones manuales (sin LLM). También «lo de siempre»:
  `GET /api/meals/usual`, `GET /api/meals/usual-portions` y `POST /api/meals/:id/repeat` (registra la copia y guarda en el chat
  el mensaje del usuario y el del asistente con su tarjeta; ningún modelo interviene). Y `GET /api/quality/week?end=`:
  calidad de la dieta de los 7 días que terminan en `end` (`WeeklyQualityDTO`, de `services/quality.ts`).
- `src/routes/exercise.ts` — sección «Ejercicio» (sin LLM), todo bajo `/api/exercise`: `day`, `week`, `catalog`, `routine`
  (GET/PUT), `routine/confirm` (POST idempotente por día; deja en el chat el par de mensajes con la tarjeta `workout`),
  `workouts/:id` (GET/DELETE) y `entries/:id` (PATCH, admite carga). Para apuntar desde la web: `recent` (GET, lo que sueles
  hacer), `preview` (POST, kcal y niveles por músculo de una lista sin guardar; `workoutId` opcional = con el peso de esa sesión), `workouts` (POST, sesión MANUAL idempotente
  por `clientRequestId`, `date` opcional de hoy a 6 días atrás), `workouts/:id/entries` (POST), `workouts/:id/restore` (POST,
  deshacer un borrado; 409 si es una rutina y ese día ya hay otra confirmada), `entries/:id` (DELETE; la última borra la sesión y devuelve `workout: null`) y `routine` (DELETE).
  `day`, `week` y `preview` llevan `levels` (0-3 por músculo) y `muscles` (series equivalentes).
  `muscle/:muscle` (GET; músculo fuera de la lista cerrada → 400): última vez que se trabajó y sus ejercicios ya ordenados (`MuscleFocusDTO`).
- `src/routes/chat.ts` — historial, `POST /api/chat` (multipart → respuesta SSE) y validación de aprendizajes.
- `src/routes/agents.ts` — configuración de modelos, eficacia, ejecuciones, mapa de turnos (`/api/turns`), inventario del harness, logs y
  `/api/events` (canal de cambios en vivo).
- `src/routes/speech.ts` — `GET /api/transcribe` (¿hay voz?) y `POST /api/transcribe` (multipart `audio` → `{ text }`). No registra nada.
- `src/routes/clientLog.ts` — `POST /api/client-log`: logs del navegador (errores JS, cortes del chat, micrófono) con `src: 'web'`.
- `src/lib/logs.ts` — pino a consola, `logs/app.log` (rota a 20 MB) y 5.000 líneas en memoria, rellenadas desde el fichero al
  arrancar. `recentLogs` filtra por nivel, origen (`src`: api | web | harness), id (reqId/turnId/clientId) y texto.
- `src/lib/sse.ts` — utilidad de Server-Sent Events.
- `src/lib/auth.ts` — candado de sesión sobre todo `/api/*`, rutas `/api/auth/*` (login, logout, me, password),
  prefijos solo de administrador y freno de intentos. Las rutas usan `req.user` (nunca un usuario fijo).

## Reglas

- **Logs:** el `reqId` es el `X-Request-Id` que manda la web (un id por mensaje o nota de voz), así una búsqueda por id
  junta navegador, servidor y agentes. Cada línea lleva `user`. Un fallo nuevo que se pueda desviar en silencio
  merece un `req.log.warn` con los datos para entenderlo (no solo el mensaje de error).

- Entrada siempre validada con zod (los esquemas viven en `shared/`).
- Errores: `ZodError` → 400 (`{ error: 'Datos no válidos', details }`), `RangeError` → 400 (`{ error }` con el mensaje para la
  persona), `NotFoundError` → 404, `ConflictError` → 409, lo demás → 500 y al log. No se filtran trazas al cliente.
- Una corrección desde el dashboard llama a `maybeRunLearningPass` en segundo plano.
- Toda ruta nueva queda protegida sola; si es de configuración u observabilidad global, añade su prefijo a
  `ADMIN` en `src/lib/auth.ts`. Ver `docs/DECISIONES.md` §15.

Tests: `tests/api.integration.test.ts` (agente simulado + PostgreSQL real) y `tests/carreras.integration.test.ts` (peticiones
gemelas a la vez, fechas imposibles, topes y 409).

## Salud y avisos

- `src/routes/wellbeing.ts` — `GET /api/wellbeing`, `PUT /api/wellbeing/supplements/:id`, `PUT /api/wellbeing/sleep` y, bajo
  `/api/push`: estado (GET), `subscribe`, `unsubscribe`, `reminders` (PUT) y `test` (aviso de prueba a tus dispositivos).
- `GET /api/exercise/week` admite `period` (`7d` | `week` | `30d` | `month`).
- `server.ts` crea el `PushSender` y lanza `reminders.runReminders` cada 5 minutos. `buildApp({ pushSender })` deja a los
  tests poner uno simulado. Test: `tests/wellbeing.integration.test.ts`.

## Asistente de rutinas

- `POST /api/exercise/routine/plan` — respuestas de la entrevista → semana propuesta (`RoutinePlanDTO`). Sin modelo y
  sin guardar nada. `PUT /api/exercise/routine` admite `weeks` (vigencia) y `GET` devuelve `endsOn` / `expired`.
