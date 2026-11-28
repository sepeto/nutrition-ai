# services/ — lógica determinista

Aquí está todo lo que **no** es LLM: guardar, corregir, calcular y agregar. Lo usan por igual la API
(dashboard) y las herramientas de los agentes, así que una corrección hecha desde el chat y otra desde el
dashboard pasan por la misma función.

| Fichero | Responsabilidad |
|---|---|
| `nutrition.ts` | Cálculo puro: macros por gramos, sumas, reparto de kcal por macro, línea temporal, y extras (fibra, azúcares, saturadas, sal) con su cobertura |
| `meals.ts` | Registrar y corregir comidas. Cada escritura es una transacción que guarda la corrección y recalcula el día |
| `usual.ts` | «Lo de siempre», sin tabla propia: comidas habituales (mismos alimentos ≥ 2 veces en 60 días), `repeatMeal` (copia con `logMeal`, origen `REPEAT`, idempotente) y ración habitual (mediana de gramos en 90 días, ≥ 3 registros) |
| `summaries.ts` | Día completo, rangos y medias (`DailySummary` es una caché recalculable) |
| `catalog.ts` | Búsqueda de alimentos: catálogo propio → Open Food Facts → estimación. De OFF guarda también extras, ingredientes, alérgenos y NOVA (`offLabel`); `npm run catalogo:off` rellena los ya importados |
| `foods.ts` | Mantenimiento del catálogo por el usuario: alta, corrección (recalcula el histórico) y fusión de duplicados |
| `steps.ts` | Mapa del turno: guarda pasos (`TraceStep`), los arma con notas de jueces y un paso «resto» que cuadra con el coste real; reconstruye turnos antiguos desde `AgentRun` |
| `usage.ts` | Gasto en la API: tokens y dinero por día/hora, modelo, agente y turno (sale de `AgentRun`) |
| `users.ts` | Usuario, objetivos, preferencias, peso |
| `profile.ts` | Ficha (altura, edad, sexo, actividad, meta, restricciones, notas) y objetivo sugerido (Mifflin-St Jeor, cálculo puro) |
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
- Borrar una comida es marcarla (`deletedAt`), no eliminarla.
- `logMeal` es idempotente por `clientRequestId`: un reintento no duplica la comida.
- Las funciones devuelven DTO de `shared`, no filas de Prisma.
- Todas las funciones reciben `userId`; quién es lo decide la sesión en la API. `users.getDefaultUser()` existe
  solo para scripts de consola (smoke, eval), nunca para HTTP.

Tests: `tests/nutrition.test.ts` (puro) y `tests/meals.integration.test.ts`, `tests/usual.integration.test.ts` (PostgreSQL real).
