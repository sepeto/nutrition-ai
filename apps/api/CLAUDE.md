# apps/api/ — backend HTTP (Fastify)

Capa fina: valida la entrada, llama a `services/` o al `harness/` y devuelve DTO. Aquí no hay lógica de negocio.

- `src/server.ts` — arranque. Escucha solo en `127.0.0.1:4200`; a la red sale la web, que hace de proxy.
- `src/app.ts` — construye la app (errores, logs, fotos). Los tests la usan con `inject`, sin abrir puerto.
- `src/routes/dashboard.ts` — día, rango, peso, objetivos y correcciones manuales (sin LLM).
- `src/routes/chat.ts` — historial, `POST /api/chat` (multipart → respuesta SSE) y validación de aprendizajes.
- `src/routes/agents.ts` — configuración de modelos, eficacia, ejecuciones, mapa de turnos (`/api/turns`), inventario del harness, logs y
  `/api/events` (canal de cambios en vivo).
- `src/routes/speech.ts` — `GET /api/transcribe` (¿hay voz?) y `POST /api/transcribe` (multipart `audio` → `{ text }`). No registra nada.
- `src/lib/logs.ts` — pino a consola, `logs/app.log` y un búfer en memoria para la pestaña Monitor.
- `src/lib/sse.ts` — utilidad de Server-Sent Events.
- `src/lib/auth.ts` — candado de sesión sobre todo `/api/*`, rutas `/api/auth/*` (login, logout, me, password),
  prefijos solo de administrador y freno de intentos. Las rutas usan `req.user` (nunca un usuario fijo).

## Reglas

- Entrada siempre validada con zod (los esquemas viven en `shared/`).
- Errores: `ZodError` → 400, `NotFoundError` → 404, lo demás → 500 y al log. No se filtran trazas al cliente.
- Una corrección desde el dashboard llama a `maybeRunLearningPass` en segundo plano.
- Toda ruta nueva queda protegida sola; si es de configuración u observabilidad global, añade su prefijo a
  `ADMIN` en `src/lib/auth.ts`. Ver `docs/DECISIONES.md` §15.

Tests: `tests/api.integration.test.ts` (agente simulado + PostgreSQL real).
