# apps/web/ — interfaz (Next.js, React, Tailwind, Recharts)

@AGENTS.md

Móvil primero. Una sola página con cuatro pestañas (Chat · Hoy · Ejercicio · Ajustes); la pestaña activa va en el `#hash` de la URL
(`#chat`, `#dashboard` = Hoy, `#exercise`, `#settings`, `#settings/<sección>`). Modelos y Monitor son secciones de Ajustes, solo de administrador.

- `lib/nav.ts` — el historial: `navigate(ruta)` (pestañas y secciones) y `useBackLayer(activo, alVolver)` para lo que se
  abre encima (lo usan `Sheet` y el músculo tocado). **«Atrás» deshace lo último abierto** (panel → músculo → sección) y
  desde una pestaña vuelve a Chat. Un panel o estado nuevo que tape la pantalla lleva su `useBackLayer`. No usar
  `location.hash = …` ni `replaceState(null, …)`: pisan el rastro (`history.state.nai`). Las reglas, en `planNavigation`.
- La carcasa es fija (`fixed … h-dvh overflow-clip`) y **el documento nunca se desplaza**: solo el contenedor de cada
  pestaña, que va con `relative` para que lo `sr-only` y lo absoluto se mueva con él (si no, alarga la página y deja un
  hueco en blanco). La barra de pestañas del móvil va dentro del flujo, no fija: no hay que reservarle sitio.
- `app/page.tsx` — carcasa y navegación. `lib/navLogic.ts` — lista de pestañas (`TABS`: una pestaña nueva es una línea ahí y su vista
  en `page.tsx`), secciones de Ajustes y lectura del hash; traduce los enlaces antiguos `#models` y `#observability/...`. Con tests.
- `app/globals.css` — tokens de color (claro/oscuro) y piezas comunes.
- `app/api/[...path]/route.ts` — proxy de `/api/*` al backend. El navegador nunca habla con el 4200. Reenvía la cookie de sesión.
- `app/login/page.tsx` — pantalla de entrada. `proxy.ts` manda a ella si no hay cookie; la validez la decide la API.
- `components/AccountMenu.tsx` — menú de cuenta (cambiar contraseña, cerrar sesión).
- `components/SettingsView.tsx` — Ajustes: lista → sección → volver. Para todos: «Mi ficha y objetivos» (`ProfileCard`), «Mi rutina»
  (`RoutineEditor`), «Mis comidas habituales» (con «Registrar ahora») y «Mis raciones habituales» (solo lectura). Solo admin (`useMe`): Modelos y Monitor.
- `components/ExerciseView.tsx` — pestaña «Ejercicio», en este orden: kcal y cuerpo (conmutador «Este día / 7 días» fuera de
  la figura), aviso de peso sin anotar (`WeightNudge`, solo si ese día hay sesiones calculadas con el peso supuesto), sesiones
  del día, rutina de hoy («Hecho» → `POST /api/exercise/routine/confirm`; «Editar rutina» / «Crear mi rutina» abren
  `RoutineEditor` en un panel), semana (plegada si no hay series), y el único botón principal, **siempre** fijo abajo
  («+ Añadir ejercicio», también en el primer uso; en otro día dice a cuál: «· ayer, viernes 27»). Mientras carga pinta
  esqueletos (`.skel`), no un texto. En escritorio (`lg`) son dos columnas con el cuerpo fijo a la izquierda. «Hoy» es el día
  nutricional (cambia a las 7:00): `effectiveToday` evita que la cabecera y la rutina discrepen si `/api/meta` quedó viejo,
  y de madrugada `lateNightNote` lo explica. Tocar un músculo enseña su carga y, debajo, `MuscleFocusCard`.
- `components/MuscleFocus.tsx` — del músculo a sus ejercicios (`GET /api/exercise/muscle/:id`; el orden y el motivo vienen
  del servidor). `MuscleFocusCard`: última vez y los tres mejores, cada uno con «cómo se hace» y un botón que lo apunta de
  un toque con la última cantidad (con «Deshacer») o, si nunca se ha hecho, abre las cantidades (`initialExercise` de
  `AddExerciseSheet`). `MuscleSheet` («Ver todo sobre este músculo»): carga frente a la zona, cinco ejercicios y filtro por sitio.
- `components/BodyFigure.tsx` — **único punto por el que se pinta el cuerpo**. Conmutador 3D / Plano (`.seg-lg`), una sola
  leyenda (la del 3D va dentro de su marco; la plana solo con la figura plana) y un «?» que explica los niveles
  (`levelHelp`). `compact` es la versión pequeña del panel de añadir; pasa el mapa plano a `Body3D` como `placeholder`.
- `components/MuscleMap.tsx` — figura 2D de frente y de espaldas (trazados en `lib/muscleShapes.ts`, medio cuerpo espejado).
  Pinta los niveles 0-3 que da la API (`--m0`…`--m3`); también `MuscleMini` (listas), `MuscleLegend` y `LevelDot`.
- `components/AddExerciseSheet.tsx` — panel «Añadir ejercicio» en dos pasos, de alto estable (`Sheet tall`, resumen y texto
  de músculos con sitio reservado: nada salta): `ExercisePicker` (buscador **sin foco en táctil**, filtros visuales:
  «dónde» en cinco botones con icono y recuento, y los 14 músculos como mini cuerpos (`MuscleMini`) en tres filas,
  «lo que sueles hacer» con un chip que añade lo último de un toque, «Para empezar» si no hay historial,
  esqueleto y «Reintentar» si el catálogo falla) y cantidades (`AmountControls`: atajos, − / + grandes con los topes de
  `AMOUNT_LIMITS`, carga opcional). Cuerpo y kcal en vivo con `usePreview` (`POST /api/exercise/preview`, 220 ms de espera,
  con `workoutId` al añadir a una sesión que ya existe, y dos reintentos callados). El subtítulo dice dónde se guarda
  («Añadir a: hoy, sábado 28»). El `clientRequestId` es uno por contenido del panel, no por intento: reintentar no duplica.
  Encadena varios («Añadir otro»). Lo reutilizan la pestaña, la tarjeta de sesión y el editor de rutina (cada uno su `submit`).
- `lib/useCatalog.ts` — catálogo de ejercicios con SWR: copia en `sessionStorage`, una hora sin repetir la petición, dos
  reintentos y `retry`. `ExerciseView` lo pide (y los recientes) al montar: el panel abre con la lista ya puesta.
- `components/Sheet.tsx` — panel modal (hoja inferior en móvil, ventana en escritorio): foco atrapado, Esc, pila de paneles.
- `components/Toast.tsx` — avisos con «Deshacer» (`toast`, `toastError`, `ToastHost` montado en `page.tsx`). Sustituyen a `confirm()`.
- `components/MoveAnimation.tsx` + `lib/moveFrames.ts` — «vídeos» propios: figura articulada en SVG, poses resueltas con
  cinemática inversa y emitidas como `@keyframes` CSS, sobre el mismo marco oscuro que el cuerpo 3D; músculos principales
  en `--m3` y de apoyo en `--m1`, pausa, y con `prefers-reduced-motion` dos posiciones fijas. Se asocian por
  `ExerciseDTO.animation` y **todo el catálogo tiene la suya** (175 movimientos; hay test). Las piezas comunes están en
  `lib/moveKit.ts`; los 19 primeros (con indicaciones de técnica propias) en `moveFrames.ts`; el resto, sin indicaciones
  (debajo van los pasos `howTo` del ejercicio), en `lib/movesStrength.ts` (fuerza) y `lib/movesMobility.ts` (cardio,
  calentar y estirar). Lo que de perfil no se vería se dibuja de frente (`near` = lado derecho). `moveFor` devuelve
  `null` con cualquier clave que no conozca. Atrezo: banco (`Move.bench`), mancuerna, disco, barra de dominadas, comba y,
  por movimiento, tramos y aros fijos (`Move.lines`, `Move.dots`: pared, poste, respaldo, balón). `moveViewBox` encuadra
  cada figura. Un movimiento nuevo: su pose, su entrada en `STRENGTH_MOVES` o `MOBILITY_MOVES`, su clave en
  `MOVE_ANIMATIONS` y el nombre del ejercicio en `ANIMATION_BY_NAME` (ambos en `shared/src/exercise.ts`).
  `MoveThumb` es la miniatura de las listas: las dos posiciones de `Move.still` alternándose, con trazos sueltos.
  `ExerciseInfo.tsx` es el panel «Cómo se hace» (animación y, debajo, indicaciones o pasos) e `InfoThumb` lo que lleva el
  botón de cada fila (la miniatura o, si el ejercicio no es del catálogo, `InfoIcon`).
- `components/MoveAnimation3D.tsx` + `lib/move3d/` — el mismo monigote en 3D, para girarlo: conmutador «Plano / 3D / Maniquí» dentro del
  marco de `MoveAnimation` (se recuerda en `localStorage`, `nai-move-view`; empieza en Plano). No hay posturas nuevas:
  `lift.ts` da volumen a las planas según desde dónde está dibujado cada movimiento (`viewOf`: `side` separa los lados en
  profundidad; `front` los ensancha; `flat`, tumbado de lado, no separa nada) y `scene.ts` las pinta con three (cilindros
  y esferas, músculo como relieve en su cara del hueso, atrezo con fondo), con giro por arrastre (un dedo gira e inclina, el pellizco o la rueda acercan; el lienzo va con `touch-action: none`) y
  vistas «Lado · Frente · Arriba», que devuelven el tamaño de salida. Un movimiento nuevo dibujado de frente se añade a `FRONT_VIEW` (hay test que lo exige). Lo dibujado de frente
  no tiene dato de fondo: girado queda plano y la ficha lo avisa. La comba no se pinta en 3D.
- `lib/maniqui/` — tercera vista del movimiento, «Maniquí»: el cuerpo 3D detallado (`body3d`) cortado en 13 piezas rígidas con una
  rótula por articulación. `pieces.ts` reparte cada triángulo de la anatomía en su pieza (los músculos de brazo y pierna van enteros
  con su hueso), `rig.ts` saca la matriz de cada pieza de la misma postura plana (piernas y, si `handsPlanted`, brazos y tronco, clavados
  al dibujo; si no, brazos y tronco con su largo anatómico) y `scene.ts` lo pinta con el mismo contrato que el monigote
  (`MoveSceneOptions` → `MoveScene`), con su atrezo en metros. `MoveAnimation3D` monta uno u otro según `figure`. Solo se ofrece en
  movimientos de perfil (`viewOf(id) === 'side'`); en los demás, quien tenía «Maniquí» guardado ve el 3D de siempre. Materiales
  estándar, sin los sombreadores de `body3d`. Un músculo o un loft nuevo en `anatomy.ts` entra solo (hay test que lo comprueba).
- `Body3D` — al elegir un músculo pinta dentro del visor una pastilla («Cargando ejercicios…» y luego «Ejercicios de pecho ↓», con
  la parte si hay una elegida) que baja hasta `#muscle-focus`: la tarjeta queda fuera de pantalla en el móvil. Antes de la
  pastilla, una flecha de luz con partículas baja del músculo hasta ella (`lib/body3d/trail.ts`, canvas 2D sobre el visor; no
  se lanza con «reducir movimiento» ni en el visor compacto).
- `components/WorkoutCard.tsx` — tarjeta de sesión, **la misma** en el chat (`WorkoutCardById`) y en Ejercicio: corregir en
  línea (PATCH agrupado; `correctedAmount` deja pasar de minutos a series y al revés), quitar un ejercicio, añadir otro y
  «Eliminar sesión» como enlace discreto al final; todo con «Deshacer» (10 s), sin confirmaciones.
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

## PWA, avisos y salud

- `public/sw.js` — service worker: copia para leer sin conexión (lista cerrada `DATA_PATHS`: una lectura nueva que deba
  verse sin red se añade ahí) y recepción de avisos. `proxy.ts` lo deja pasar sin sesión.
- `components/PwaSetup.tsx` — registro del service worker, banda «Sin conexión», `usePushDevice` e instalación.
  `lib/pwaLogic.ts` es su parte pura (con tests).
- `components/RemindersCard.tsx` — Ajustes → «Avisos y app»: activar en este dispositivo, qué avisos y a qué hora.
- `components/WellbeingCard.tsx` — «Suplementos y sueño» en Hoy.
- `ExerciseView` — periodo de la carga por músculo (chips; se recuerda en `localStorage`) y diferencia con el periodo anterior.
- `ProfileCard` — peso dentro de la ficha y «Ajustar a mano» el objetivo.

## Partes del músculo, cuello y estiramientos

- `MuscleFocusCard` — **lo único que hay debajo del cuerpo** al tocar un músculo (sin músculo, `MuscleHint`): título
  («Pecho · superior») y una línea con su carga, sus partes en UNA fila de botones («Todo» + una por parte; las series
  de cada parte están en las etiquetas del cuerpo 3D), pestañas «Fortalecer / Estirar» y la lista filtrada por la parte
  (`suggestionsOfPart`). Cada fila: nombre y una sola línea (con parte, «N % a esta parte»; sin ella, dónde se hace).
  No añadir aquí paneles desplegables ni repetir datos que ya salen en el cuerpo: se quitaron por liosos.
- Estiramientos: hay al menos uno por músculo y cada uno trae `ExerciseDTO.howTo` (pasos de «cómo se hace», del catálogo).
  La pestaña «Estirar» de la tarjeta enseña el primer paso en cada fila; `ExerciseInfoSheet` los lista numerados.
  `components/StretchToday.tsx` («Estira lo de hoy», bajo las sesiones): un estiramiento por músculo principal trabajado
  ese día (`stretchesForDay`), que se apunta de un toque con 2 × 30 s; el músculo ya estirado sale de la lista.
- Calentamientos: `ExerciseDTO.warmup` (van siempre con `stretch`: no suman carga). La tarjeta del músculo tiene tres
  pestañas, «Calentar · Fortalecer · Estirar»; calentar y estirar enseñan los de la parte elegida y, si no tiene propios,
  los del músculo entero. La ficha de un ejercicio de fuerza lleva «Antes / Después» (`aroundExercise`): su calentamiento
  y su estiramiento, que abren su propia ficha.
- Partes sobre el 3D: `PART_BANDS` (`lib/body3d/logic.ts`) ya no son franjas rectas sino abanicos que siguen las fibras
  (`partT`: la misma cuenta en el sombreador y en el toque). El glúteo tiene tres partes: mayor, medio y menor.
- Ficha de un ejercicio (`ExerciseInfoSheet`): animación si la hay o, si no, sus pasos (`howTo`); «Dónde trabaja» con una
  frase (`mainWork`: músculo y parte que más se lleva) y el reparto de ese músculo ya abierto; y «Antes / Después».
- Abdominales (superior, inferior, oblicuos) y trapecio (superior, medio, inferior) también tienen partes. En `PART_BANDS`,
  `outer` marca una parte que no sale del abanico sino de estar más allá de un borde (los oblicuos); usar siempre `partIndex`.
- «Core» es la cuarta parte de abdominales (`abdominales.profundo`): tiene botón, ejercicios y dibujo, pero no franja en
  el 3D (`DEEP_PARTS`: es un músculo profundo). Con más de tres partes, los botones van en filas de tres.
- El cuello tiene trazado en `muscleShapes.ts` (frente y nuca) y dos relieves en `body3d/anatomy.ts`.
- `ExercisePicker` — quinto filtro «Estirar» (un estiramiento solo sale ahí, no en «En casa») y los 16 músculos más
  «Todos» en rejilla de cuatro (aductores y tibial son los últimos: un músculo nuevo es una entrada en `MUSCLES`, su trazado en
  `muscleShapes.ts`, su relieve en `body3d/anatomy.ts` y su giro en `MUSCLE_AZIMUTH`).
- Un músculo nuevo con partes: su entrada en `PART_SHAPES` (hay test que lo exige). Una parte profunda (el core) no
  tiene franja en el 3D: va en `deep` de `PART_BANDS` y se pinta como faja rayada encima de las demás.
- `components/FocusBars.tsx` — «qué trabaja y cuánto» un ejercicio: una barra por músculo (`ExerciseDTO.focus`) y, al tocar uno con partes,
  su reparto.
  La figura de un ejercicio suelto y el cuerpo del panel de añadir pintan el reparto (`focus`), no la carga.
- Efectos de Ejercicio en `globals.css`: `.vol` / `.vol-soft` (volumen), `.pop`, `.row-in`, `.bar-grow`, `.press`, `.part-on` / `.part-dim`.
  Cualquier animación nueva se anula en el bloque `prefers-reduced-motion`.

## Asistente de rutinas

- `components/RoutineWizard.tsx` — la «varita»: entrevista de toques con forma de conversación (cada respuesta queda
  como globo y se puede tocar para cambiarla), franja fija con la semana propuesta (`WeekStrip`, un `MuscleMini` por día)
  que se rehace con cada respuesta, y al final el detalle por día y las notas. No guarda: entrega la propuesta con
  `onDraft`. La calcula el servidor (`POST /api/exercise/routine/plan`). `WandIcon` es su icono.
- `RoutineEditor` lo aloja: tarjeta «Asistente de rutinas» arriba (o `startWizard`), y al recibir el borrador lo deja
  sin guardar, con «↻» por ejercicio (`swapRow`) y el botón «Crear rutina». «¿Cuánto dura?» fija la vigencia (`weeks`).
- `ExerciseView` — sin rutina: «Crear con el asistente» / «Crearla a mano»; caducada: «Nueva con el asistente» / «Renovarla».
- `lib/routineWizardLogic.ts` — lo puro (pasos, valores de partida, textos, propuesta → filas, cambiar por otro), con tests.
