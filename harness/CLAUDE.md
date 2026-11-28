# harness/ — la parte agéntica

Todo lo que usa el Claude Agent SDK está aquí y solo aquí. El resto de la app lo usa a través de
`src/index.ts` (`runChatTurn`, `maybeRunLearningPass`, `describeHarness`).

## Dos mitades que no hay que confundir

| | `workspace/` | `src/` |
|---|---|---|
| Qué es | El **proyecto de Claude Code que ven los agentes** en producción | El código TypeScript que los lanza |
| Contiene | `CLAUDE.md`, `.claude/agents`, `.claude/skills`, `.claude/rules` | runtime, herramientas, jueces, trazas |
| Lo lee | El SDK (`cwd` = `workspace/`, `settingSources: ['project']`) | Node |
| Se cambia para | Cambiar **cómo se comporta** un agente (texto, sin tocar código) | Cambiar qué puede hacer |

Este fichero y el `CLAUDE.md` de la raíz son documentación para quien programa. `workspace/.claude/settings.json`
los excluye (`claudeMdExcludes`, con las rutas de local y de `/app` en el contenedor) junto con `~/.claude/CLAUDE.md`:
Claude Code sube por las carpetas padre cargando cada `CLAUDE.md`, y sin esto los agentes leían documentación
de desarrollo e instrucciones personales. Comprobar qué carga cada agente: `npm run contexto -w @nutrition/harness`.

## workspace/

- `CLAUDE.md` — principios comunes a todos los agentes.
- `.claude/agents/<nombre>.md` — un agente por fichero: `orchestrator` (habla con el usuario y registra),
  `food-vision` (mira fotos), `food-research` (investiga en la web lo que falta en el catálogo), `nutrition-coach`
  (analiza y propone), `learning-memory` (propone reglas). `food-research` no tiene modelo propio en la pestaña Modelos:
  hereda el del orquestador.
  El frontmatter fija herramientas, skills y el razonamiento (`effort: low|medium|high`; sin él, el subagente hereda
  el `low` del orquestador). **El modelo no está aquí**: lo inyecta `agentDefs.ts` desde la
  configuración guardada en la base de datos (pestaña Modelos).
- `.claude/skills/<nombre>/SKILL.md` — procedimientos que el agente carga cuando los necesita (`registrar-ejercicio`
  para sesiones y rutinas).
- `.claude/rules/core/` — reglas base, escritas a mano. `.claude/rules/learned/` — reglas que el usuario ha
  validado; las escribe `services/learning.ts` al aceptar una propuesta. Cualquier `.md` ahí se carga como regla.

## src/

- `chatTurn.ts` — un turno completo. Empieza a leer por aquí.
- `runtime/runAgent.ts` — el **único** sitio que llama a `query()` del SDK. Fija permisos, recoge uso y traza.
- `runtime/agentDefs.ts` — lee los `.md` de agentes y les pone el modelo configurado.
- `tools/nutritionServer.ts` — servidor MCP en proceso: las herramientas son envoltorios finos de `services/`. `search_food`
  añade `usual_grams` (ración habitual de ese usuario, `services/usual.ts`) cuando la hay; lo explica su descripción, no los prompts.
  `get_history` lleva `week_quality` (calidad de la dieta de 7 días con su cobertura, `services/quality.ts`), explicado en su
  descripción; test sin modelo: `tests/qualityTool.integration.test.ts`.
  Ejercicio: `search_exercise`, `log_workout` (emite el artefacto `workout`; `performed_at` nunca futuro y como mucho 6 días
  atrás, `workouts.assertPerformedAt`), `update_workout_entry`, `delete_workout`,
  `get_routine`, `set_routine`; `get_day` devuelve además `exercise` y `energy`, y su `goal`/`remaining` ya son los del día
  (kcal + mitad del ejercicio). Las kcal de ejercicio nunca las pone el modelo. Test sin modelo: `tests/exerciseTools.integration.test.ts`.
- `judges/judge.ts` + `judges/*.md` — juez por agente (orquestador incluido desde el 24-11-2026) y meta-juez; las rúbricas son
  Markdown. Cada veredicto trae nota, justificación y `improvement` (una mejora concreta). Se ven en Monitor → Evaluaciones.
- `learningPass.ts` — tras 3 correcciones sin estudiar, lanza a `learning-memory`.
- `observability/` — trazas a Langfuse (`tracer.ts`), copia local de cada paso para el mapa del turno (`steps.ts`,
  activa al pasar `turnId` a `withTrace`) y filas `AgentRun` para el panel (`recordRuns.ts`). A Langfuse se le manda el
  coste de cada llamada calculado por nosotros: no conoce los precios de los modelos Claude 5.
- `log.ts` — `hlog`: logger del harness. La API le inyecta el suyo (`setHarnessLogger`), así fallos de agentes, jueces y
  trazas salen en Monitor → Aplicación (`src: 'harness'`). No uses `console.*` ni `.catch(() => undefined)` mudos.
- `mock.ts` — sustituto sin LLM para tests.
- `evals/` — banco de pruebas: fotos con su peso real (sacadas de correcciones de producción) en `cases.json`.
  `npm run eval` mide el error de gramos, coste y tiempo; variantes con `EVAL_VISION_MODEL`, `EVAL_VISION_EFFORT`,
  `EVAL_REPS`, `EVAL_ONLY`. Deja el resultado en `evals/results/`. **Cambiar prompts, skills o modelos = pasar el eval antes.**

## Reglas al tocar esto

- No inventes opciones del SDK. Comprueba `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts` o la
  documentación oficial (https://docs.claude.com/en/api/agent-sdk/overview).
- Cambiar el catálogo común (`save_food` sobre un alimento existente, `merge_foods`) y activar reglas FOOD es solo
  del administrador (`ctx.isAdmin`). Una regla FOOD aceptada por otro usuario se queda como PERSONAL.
- Una herramienta nueva: lógica en `services/`, envoltorio en `nutritionServer.ts`, nombre añadido al
  frontmatter del agente que la usa, y etiqueta en `TOOL_STATUS` (`runAgent.ts`).
- Los agentes no tienen `Bash` ni `Write`. Solo `Read` (limitado por un hook a las fotos exactas del turno y las de los
  últimos 10 min), `Skill`, `Agent` y las herramientas MCP propias. **Red: solo `food-research`** (`WebSearch`/`WebFetch`,
  por su frontmatter), para investigar alimentos que faltan; la media de sus fuentes la calcula `services/research.ts`.
- Con fotos, `chatTurn` lanza `food-vision` ANTES del orquestador (no lo decide el modelo). Razonamiento y vueltas del
  orquestador según `planTurn` (texto sencillo `low`; foto, corrección, coach o varias comidas `medium`).
- El backend no guarda estado de conversación: el historial viaja en el prompt desde PostgreSQL.
- La memoria automática del SDK está desactivada: el conocimiento vive en la base de datos y en `rules/`.
- Solo las skills de `workspace/.claude/skills` (`skills: [...]` + `CLAUDE_CODE_DISABLE_BUNDLED_SKILLS`), y `title` fijo
  para que el SDK no gaste una llamada al modelo en titular cada sesión. Las reglas (`rules/`) llegan solas al
  contexto de todos los agentes, subagentes incluidos: no hay que pedirles que las lean.
- Las tareas en segundo plano también (`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS`): el orquestador espera a su subagente.
  Si el SDK lanzase uno en segundo plano igualmente, `runAgent` lo cierra con su `task_notification`.
- `includePartialMessages` está activo solo para leer el `message_delta` final de cada llamada (tokens de salida reales).
  El SDK no muestra la última llamada de un subagente: el mapa lo cubre con un paso «resto» (ver `services/steps.ts`).

## Entrenamiento, suplementos y sueño

- `get_training_week` (solo `nutrition-coach`, con la skill `coaching-entrenamiento`): todo calculado por `services/training.ts`.
- `log_supplement` y `log_sleep` (orquestador): solo lo que la persona dice que ha tomado o dormido.
- Test sin modelo: `tests/trainingTools.integration.test.ts` (también comprueba que cada skill nombrada por un agente existe).
- Conocido: el juez del orquestador no ve las herramientas del subagente y puntúa bajo los turnos delegados al coach.
