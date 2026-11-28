# apps/web/ — interfaz (Next.js, React, Tailwind, Recharts)

@AGENTS.md

Móvil primero. Una sola página con cuatro pestañas (Chat · Hoy · Ejercicio · Ajustes); la pestaña activa va en el `#hash` de la URL
(`#chat`, `#dashboard` = Hoy, `#exercise`, `#settings`, `#settings/<sección>`). Modelos y Monitor son secciones de Ajustes, solo de administrador.

- `app/page.tsx` — carcasa y navegación. `lib/navLogic.ts` — lista de pestañas (`TABS`: una pestaña nueva es una línea ahí y su vista
  en `page.tsx`), secciones de Ajustes y lectura del hash; traduce los enlaces antiguos `#models` y `#observability/...`. Con tests.
- `app/globals.css` — tokens de color (claro/oscuro) y piezas comunes.
- `app/api/[...path]/route.ts` — proxy de `/api/*` al backend. El navegador nunca habla con el 4200. Reenvía la cookie de sesión.
- `app/login/page.tsx` — pantalla de entrada. `proxy.ts` manda a ella si no hay cookie; la validez la decide la API.
- `components/AccountMenu.tsx` — menú de cuenta (cambiar contraseña, cerrar sesión).
- `components/SettingsView.tsx` — Ajustes: lista → sección → volver. Para todos: «Mi ficha y objetivos» (`ProfileCard`), «Mi rutina»
  (`RoutineEditor`), «Mis comidas habituales» (con «Registrar ahora») y «Mis raciones habituales» (solo lectura). Solo admin (`useMe`): Modelos y Monitor.
- `components/ExerciseView.tsx` — pestaña «Ejercicio», en este orden: kcal y cuerpo (conmutador Hoy/Semana fuera de la figura),
  aviso de peso sin anotar (`WeightNudge`), sesiones del día, rutina de hoy («Hecho» → `POST /api/exercise/routine/confirm`;
  «Editar rutina» / «Crear mi rutina» abren `RoutineEditor` en un panel), semana, y el único botón principal fijo abajo
  («+ Añadir ejercicio»). Tocar un músculo enseña su carga y «Ver ejercicios» abre el panel filtrado por él.
- `components/BodyFigure.tsx` — **único punto por el que se pinta el cuerpo** (`{ levels, selected, onSelect, size? }`). Hoy
  delega en `MuscleMap`; el cuerpo 3D (`Body3D.tsx`, `lib/body3d/`) se enchufa aquí sin tocar las vistas.
- `components/MuscleMap.tsx` — figura 2D de frente y de espaldas (trazados en `lib/muscleShapes.ts`, medio cuerpo espejado).
  Pinta los niveles 0-3 que da la API (`--m0`…`--m3`); también `MuscleMini` (listas), `MuscleLegend` y `LevelDot`.
- `components/AddExerciseSheet.tsx` — panel «Añadir ejercicio» en dos pasos: `ExercisePicker` (buscador con foco, filtros
  En casa · Mancuernas · Gimnasio · Cardio y por músculo, «lo que sueles hacer» de `/api/exercise/recent`) y cantidades
  (`AmountControls`: atajos, − / + grandes, carga opcional). Cuerpo y kcal en vivo con `usePreview` (`POST /api/exercise/preview`,
  220 ms de espera). Encadena varios («Añadir otro»). Lo reutilizan la pestaña, la tarjeta de sesión y el editor de rutina
  (cada uno pasa su `submit`).
- `components/Sheet.tsx` — panel modal (hoja inferior en móvil, ventana en escritorio): foco atrapado, Esc, pila de paneles.
- `components/Toast.tsx` — avisos con «Deshacer» (`toast`, `toastError`, `ToastHost` montado en `page.tsx`). Sustituyen a `confirm()`.
- `components/MoveAnimation.tsx` + `lib/moveFrames.ts` — «vídeos» propios: figura articulada de perfil en SVG, poses resueltas
  con cinemática inversa y emitidas como `@keyframes` CSS; músculos que trabajan en rojo, pausa, y con
  `prefers-reduced-motion` dos posiciones fijas. Se asocian por `ExerciseDTO.animation` (11 movimientos). `ExerciseInfo.tsx` es
  el panel «Cómo se hace» (animación, claves de técnica y músculos); sin animación enseña solo los músculos.
- `components/WorkoutCard.tsx` — tarjeta de sesión, **la misma** en el chat (`WorkoutCardById`) y en Ejercicio: corregir en
  línea (PATCH agrupado), quitar un ejercicio, añadir otro y eliminar; todo con «Deshacer», sin confirmaciones.
- `components/EnergyCard.tsx` — «Balance del día» en Hoy (`DayDTO.energy`); con `energy.missing`, aviso con enlace a la ficha.
- `components/RoutineEditor.tsx` — rutina semanal (Ajustes → Mi rutina y panel desde Ejercicio): por día, ejercicios con el
  mismo panel de añadir, kcal y músculos del día por `/preview`; guarda entera con PUT y puede borrarse (con «Deshacer»).
- `lib/exerciseLogic.ts` — lo puro de Ejercicio: textos, filtros del catálogo, atajos y pasos de cantidad, valores por
  defecto (lo último hecho), filas del editor ↔ cuerpo del PUT. Con tests (también `moveFrames` y `muscleShapes`).
- `components/ChatView.tsx` — conversación, fotos y artefactos (tarjetas, respuestas rápidas, propuestas de regla). Sobre la caja,
  los chips de «lo de siempre» (`GET /api/meals/usual`): un toque registra la comida sin modelo (`repeatMeal` en `lib/api.ts`).
  Se ocultan al escribir, con fotos, grabando o con un mensaje en curso (`usualChips` en `lib/chatLogic.ts`).
- `components/MicButton.tsx` — nota de voz: un toque graba sin dedo y otro termina; mantener pulsado también vale (soltar transcribe, deslizar cancela). El texto va a la caja, no se envía solo. Va siempre en el extremo derecho y no cambia de tamaño. Oculto si la API no tiene voz.
- `lib/micStream.ts` — abre el micro (el del teléfono si hay un Bluetooth conectado) y lo deja abierto 20 s. `lib/micLogic.ts` — sus reglas puras (qué micro, qué significa soltar, mensajes de nota vacía), con tests.
- `components/DashboardView.tsx` — pestaña «Hoy»: objetivos, gráficos del día, semana, peso y comidas. El objetivo de kcal del día
  es `day.goalAdjusted` (con la línea «+N kcal por ejercicio» cuando supera al base `day.goal`); la semana usa el base.
- `components/QualityCard.tsx` — «Calidad de la semana» en Hoy: contadores de 7 días y, plegados, seis micronutrientes frente a
  su referencia. Pinta `GET /api/quality/week`; el «≥» (`atLeast`) lo decide el backend. Sin semáforos ni consejos.
- `components/ProfileCard.tsx` — ficha del usuario y objetivo sugerido frente al vigente (Ajustes → Mi ficha y objetivos).
- `components/MealCard.tsx` — la tarjeta de comida, **la misma** en chat y dashboard.
- `components/SpendView.tsx` — sección Gasto de Monitor: periodo → día por horas → modelo / agente → mensaje.
- `components/ModelsView.tsx` — Ajustes → Modelos: configuración de modelos y jueces, y panel de eficacia.
- `components/ObservabilityView.tsx` — Ajustes → Monitor: Flujo, Agentes LLM (ejecuciones con sus notas), Gasto y Aplicación (logs).
- `components/TurnMapView.tsx` — Monitor → Flujo: mapa de cada turno (mapa resumido, árbol desplegable con línea de
  tiempo y detalle por paso). Se abre directo con `#settings/monitor/turn/<turnId>` (`turnHash`; el antiguo
  `#observability/turn/<turnId>` sigue valiendo), que es el enlace «Ver cómo lo procesé» del chat.
- `components/AppLogsView.tsx` — Monitor → Aplicación: logs de servidor, móvil y agentes con filtros, seguimiento por #id y audio de notas fallidas.
- `components/EvaluationsView.tsx` — Monitor → Evaluaciones: nota media por agente, tendencia, fiabilidad del juez y mejoras propuestas.
- `lib/clientLog.ts` — `clog()` manda logs al servidor (agrupados; `sendBeacon` al ir a segundo plano) y captura errores globales.
- `lib/api.ts` — lectura con SWR, escritura con `send`, `useLiveRefresh` (refresco por eventos) y streaming del chat.
- `lib/theme.ts` — colores resueltos para Recharts. `lib/format.ts` — números y fechas en español.

## Reglas

- Lo que pueda fallar en el móvil (red, micrófono, permisos) se registra con `clog()` y el mismo id que la petición
  (`X-Request-Id`). Sin eso, un fallo en el teléfono de un usuario es invisible.

- La web no calcula nutrición: pinta lo que devuelve la API.
- Tras escribir no se toca el estado local: el backend anuncia el cambio por `/api/events` y SWR recarga.
  Si añades un endpoint de lectura, apúntalo en `AFFECTED` (`lib/api.ts`).
- La web tampoco calcula ejercicio: kcal, músculos, niveles de carga, series y balance vienen de `/api/exercise/*` y de `DayDTO`.
  Lo que aún no está guardado se pregunta a `POST /api/exercise/preview`.
- Las escrituras de Ejercicio van con `sendExercise` (`lib/api.ts`): además del aviso por `/api/events`, revalida al terminar
  para que el cambio se vea al momento. Sigue sin tocarse el estado local.
- Nada destructivo en Ejercicio pide confirmación: se hace y se ofrece «Deshacer».
- Colores de macro fijos en toda la app: proteína azul, hidratos naranja, grasa verde, calorías violeta. El ejercicio es rojo (`--move`).
  El texto nunca lleva el color de la serie; el color va en el punto o la barra de al lado.
- Un solo eje por gráfico. Calorías y gramos van en gráficos separados.
- Referencia visual aprobada: `prototipo/index.html`.
