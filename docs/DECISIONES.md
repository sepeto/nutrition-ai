# Decisiones de diseño

Cada entrada: qué se decidió, por qué, y qué se descartó. Las nuevas se añaden al final.

## 1. Webapp (PWA) en vez de app nativa de Android
La cámara del móvil se abre desde el navegador con un `<input type="file" accept="image/*">`, y la foto se
reduce a 1600 px antes de subir. Una app nativa solo aportaría cámara en segundo plano o notificaciones,
que el MVP no necesita. Queda abierta la puerta: el backend es una API HTTP normal.

## 2. La lógica determinista vive en `services/`, fuera del LLM
Sumar macros, recalcular el día o agregar la semana es código con tests. El modelo decide **qué** alimento
es y **cuántos** gramos; nunca hace la cuenta. Así un total es reproducible y una corrección desde el
dashboard y otra desde el chat pasan por la misma función.

## 3. El harness es un proyecto de Claude Code aislado (`harness/workspace/`)
Agentes, skills y reglas son ficheros Markdown en la estructura estándar `.claude/`, y el SDK los carga con
`settingSources: ['project']`. Ventajas: se puede abrir esa carpeta con Claude Code y leerlo como cualquier
proyecto; cambiar el comportamiento de un agente es editar texto; y nunca se cargan los ajustes personales
del usuario (`~/.claude`). Los `CLAUDE.md` para programadores quedan excluidos con `claudeMdExcludes`
(comprobado preguntando al agente qué instrucciones ve).

## 4. Orquestador + 3 subagentes, con el modelo inyectado desde la base de datos
El orquestador (el único que habla con el usuario y el único que registra) delega en `food-vision` y
`nutrition-coach` con la herramienta `Agent`; `learning-memory` corre aparte, después. El modelo de cada uno
no está en su `.md`: se lee de `AppSetting('modelConfig')` en cada turno, por eso el cambio en la pestaña
Modelos se aplica al siguiente mensaje sin reiniciar.

## 5. Herramientas como servidor MCP en proceso
`createSdkMcpServer` + `tool()` con esquemas zod. Se crea uno por turno, con el usuario y el turno ya
fijados en el contexto: el modelo no puede escribir en datos de otro usuario porque no elige el `userId`.
Sin `Bash`, sin `Write`, sin red. `Read` está limitado por un hook `PreToolUse` a la carpeta de fotos.

## 6. Backend sin estado de conversación
No se reanudan sesiones del SDK. El historial reciente se lee de PostgreSQL y viaja en el prompt.
Cuesta unos tokens más por turno, pero cualquier instancia puede atender cualquier mensaje, que es lo que
piden Cloud Run u otro servicio de contenedores.

## 7. Registro automático, corrección después
Decisión del usuario. Una foto o un "he comido…" se registra sin pedir confirmación; la tarjeta permite
corregir gramos o quitar ingredientes. La estimación original nunca se pisa (`gramsEstimated` frente a
`gramsConfirmed`) y cada corrección queda en `MealCorrection`.
**Pendiente de confirmar con el usuario:** las propuestas del coach ("podrías cenar…") no se registran nunca
hasta que diga que se las ha comido.

## 8. Aprendizaje: el agente propone, el usuario valida
Tras 3 correcciones sin estudiar, `learning-memory` busca patrones y crea propuestas (`LearningRecord`).
Solo al pulsar "Validar regla" se escribe el `.md` en `rules/learned/`, que el SDK carga en los turnos
siguientes. Las reglas base (`rules/core/`) no las modifica ningún agente.
La memoria automática del SDK está desactivada (`CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`): escribe fuera del
repositorio y sin validación, justo lo contrario de lo que se busca aquí.

## 9. Jueces y meta-juez, después de responder
Un juez por agente evaluado puntúa de 0 a 10 con una rúbrica en Markdown (`harness/judges/`). Un meta-juez
(Fable por defecto) revisa una muestra de esos veredictos y dice si está de acuerdo: mide de qué juez fiarse.
Todo ocurre tras enviar la respuesta, así que no añade espera. Modelos y porcentajes de muestreo son
configurables. El juez de visión vuelve a mirar la foto.

## 10. Observabilidad en dos sitios
- **Langfuse** (autoalojado, opcional) guarda la traza completa de cada turno: agentes, herramientas,
  llamadas al modelo, jueces y notas. Es donde se entiende *qué pasó dentro*.
- **Tablas propias** `AgentRun` y `JudgeVerdict` guardan lo justo para el panel de eficacia (nota, coste,
  latencia por agente y modelo). Así el panel funciona aunque Langfuse esté apagado.
- **La app** escribe logs JSON (pino) a consola, a `logs/app.log` y a un búfer que enseña la pestaña Monitor.

Langfuse v4 solo acepta trazas por OpenTelemetry: se usa `@langfuse/tracing` + `@langfuse/otel`, no el SDK antiguo.

**Mapa del turno (22-11-2026).** Langfuse es técnico, en inglés y solo abre en el portátil. Para entender
cada mensaje desde el móvil, el harness guarda además cada nodo de la traza en `TraceStep` (misma forma: turno →
agentes → llamadas al modelo / herramientas, y jueces) y Monitor → Flujo lo pinta como mapa, árbol con línea de
tiempo y detalle por paso. Detalles que salieron al montarlo:
- Langfuse no conoce los precios de Claude 5: le mandamos el coste de cada llamada (`costDetails`) y los tokens de caché.
- Los mensajes completos del SDK traen los tokens de salida del arranque (1-5); los reales vienen en el `message_delta`
  de los mensajes parciales (`includePartialMessages`).
- El SDK lanzaba subagentes en segundo plano: el orquestador decía "se lo he pasado al coach" y esperaba con otra
  llamada. Se desactivan (`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS`): un turno más claro y una llamada menos.
- La respuesta final de un subagente y las llamadas internas del motor no se ven una a una: cada agente lleva un paso
  «resto» con la diferencia hasta su coste real (`AgentRun`), para que el mapa cuadre con el Gasto.

## 11. Chat y dashboard sincronizados por eventos
Cada escritura en `services/` emite un evento en memoria; la API lo reenvía por SSE (`/api/events`) y la web
revalida los datos afectados. Con una sola instancia basta; con varias habría que cambiar el bus por
`LISTEN/NOTIFY` de PostgreSQL (está aislado en `services/events.ts`).

## 12. Catálogo propio + Open Food Facts
Primero el catálogo local (rápido y revisado), luego Open Food Facts (los aciertos se importan), y si no hay
nada el modelo estima los valores por 100 g y el alimento queda marcado como "Estimado por Claude".

**Mantenimiento por el usuario (añadido el 22-11-2026).** El orquestador puede dar de alta un alimento con
los valores que dicta el usuario, corregir uno existente y fusionar duplicados (`save_food`, `merge_foods`,
`list_added_foods` → `services/foods.ts`). Lo que da el usuario queda marcado como `USER` y gana en la búsqueda.
Corregir o fusionar **recalcula las comidas ya registradas** con ese alimento: si el dato estaba mal, el
histórico también lo estaba. Fusionar es irreversible, así que el agente solo lo hace si el usuario lo confirma.

## 12 bis. El gasto se mide con nuestros propios registros
La pestaña Gasto agrupa la tabla `AgentRun` (`services/usage.ts`) por día u hora, modelo, agente y mensaje.
El coste de cada ejecución es el que informa el SDK repartido por modelo; es una estimación muy cercana, no
la factura. Se eligió no depender de Langfuse ni de la API de facturación para que funcione siempre y en local.
Vive como sección de Monitor.

Contraste con la consola de Anthropic (22-11-2026): la consola marcaba 1,32 $ y nuestro panel 0,48 $. Causas:
(a) `db:reset-data` borraba `AgentRun`, así que desaparecía el gasto de las pruebas; ya no lo borra.
(b) El SDK puede emitir dos `result` con consumo acumulado y lo sumábamos dos veces; ahora se parte de cero y
se comprueba que lo repartido entre agentes suma `total_cost_usd`. Recuperado lo borrado desde las trazas de
Langfuse (dos turnos solo con su coste total, agente "recovered"), el panel quedó en línea con la consola.
En la consola este gasto aparece como **Claude Code** porque el Agent SDK usa ese motor por dentro.
**Regla: el registro de gasto no se borra nunca**, ni siquiera el de pruebas.

## 13. Solo la web sale a la red
El backend escucha en `127.0.0.1`. La web escucha en la red local y reenvía `/api/*`. Un solo puerto
abierto y la clave de Anthropic nunca está en un proceso alcanzable desde fuera.
Desde el 22-11-2026 hay login (ver §15).

## 14. Nube sin decidir
Nada depende de Docker ni de un proveedor: PostgreSQL por `DATABASE_URL`, fotos tras la interfaz
`ImageStorage`, Langfuse por variables. Ver `infrastructure/CLAUDE.md`.

## 15. Login propio con email y contraseña, sin registro abierto (22-11-2026)
Para poder publicarla en internet y tener varios usuarios. Sin dependencias nuevas:
- **Contraseñas:** hash scrypt de `node:crypto` con sal por usuario (`services/auth.ts`). Nunca se guardan en claro.
- **Sesiones en PostgreSQL** (`Session`), no JWT: así cerrar sesión o cambiar la contraseña las invalida al momento.
  La cookie `nai_session` (HttpOnly, SameSite=Lax, `Secure` con `COOKIE_SECURE=true`) lleva un token aleatorio;
  la tabla guarda solo su SHA-256. Duran 30 días y se renuevan con el uso.
- **Quién es el usuario lo decide la API**, en un único `onRequest` (`apps/api/src/lib/auth.ts`). La web solo
  redirige a `/login` si no hay cookie; el proxy reenvía `Cookie`/`Set-Cookie` y `X-Forwarded-For`.
- **Sin registro abierto**: cada usuario gasta la clave de Anthropic, así que las altas se hacen por consola
  (`npm run user -- crear …`). El primer usuario es administrador.
- **Administrador**: además de lo suyo, ve Modelos y Monitor (configuración, gasto y trazas de **toda** la app).
  Un usuario normal solo ve Chat y Dashboard con sus datos; la API le responde 403 en lo demás.
- **Freno a la fuerza bruta**: 10 fallos por IP cada 15 min → 429. El login no revela si un email existe.
- Sustituye al candado HTTP Basic de `apps/web/proxy.ts` (`APP_PASSWORD`), que ya no existe.

El catálogo de alimentos es común a todos los usuarios. Las reglas aprendidas, ver §16.

## 16. Ficha del usuario y reglas de dos tipos (22-11-2026)
- **Ficha** (`UserProfile`, 1:1 con `User`): altura, fecha de nacimiento, sexo, actividad, meta (perder, mantener,
  ganar), restricciones/alergias, dieta y notas libres. Todo opcional; se rellena en el Dashboard o hablando con el
  agente (`update_profile`). El peso sigue en `WeightLog`.
- **Objetivo sugerido por código** (`services/profile.ts`): Mifflin-St Jeor × factor de actividad, −20 % para perder
  y +10 % para ganar, con un suelo de 1200/1500 kcal. Proteína a 1,6-2,0 g/kg y grasa al 27 %; el resto, hidratos.
  El modelo no hace la cuenta: la aplica con `apply_suggested_goal` cuando el usuario acepta.
- **Las restricciones son obligatorias** para coach y orquestador (prompts de `orchestrator.md` y `nutrition-coach.md`).
- **Reglas aprendidas con `scope`**: `FOOD` (sobre el alimento o el plato) se escribe en `rules/learned/*.md` y vale
  para todos; `PERSONAL` (hábito de un usuario) solo vive en la base de datos y le llega por `get_profile`
  (`personal_rules`). En la duda, el agente elige PERSONAL. La tarjeta del chat dice a quién afecta antes de validarla.

## 17. Juez externo con Claude Code (22-11-2026)

Además de los jueces por API, las ejecuciones se pueden puntuar desde Claude Code con la suscripción
(skill `.claude/skills/juez-externo`, script `harness/scripts/juez-externo.ts`, envoltorio `infrastructure/prod/juez-externo.sh`).
Exporta rúbrica + encargo + respuesta + fotos + correcciones del usuario, y guarda la nota como un `JudgeVerdict`
con `judgeModel = "<modelo> · claude-code"` (el modelo real de la sesión de Claude Code), así sale en Eficacia junto a los demás jueces.
- Por qué: un modelo grande (Opus o Fable) por la suscripción no cuesta API y sirve de referente; sirve para calibrar si el juez barato
  de tiempo real (Haiku) puntúa parecido.
- Las correcciones del usuario entran como verdad: la nota mide aciertos reales, no solo plausibilidad.
- Solo a petición del usuario en una sesión interactiva. No se automatiza con `claude -p` en el servidor: la
  suscripción es para uso personal, no para dar servicio a la app.

## 18. Contexto de los agentes: solo lo suyo (23-11-2026)

Capturando las peticiones reales al API se vio que los agentes cargaban de más:
- `CLAUDE.md` de carpetas padre: en local el `~/.claude/CLAUDE.md` personal (≈2.500 tokens) y en producción
  `/app/CLAUDE.md` y `/app/harness/CLAUDE.md` (documentación de desarrollo). Ahora en `claudeMdExcludes`.
- Skills de Claude Code (dataviz, code-review…) y de `.claude/skills` de la raíz: `skills` con la lista del workspace,
  `CLAUDE_CODE_DISABLE_BUNDLED_SKILLS=1` y `.claude` fuera de la imagen Docker.
- Una llamada extra por sesión para generar el título: `title` fijo la evita (también en jueces y meta-juez).
- Food Vision intentaba abrir `.claude/rules/learned/` y el hook se lo denegaba. Las reglas ya le llegan en el contexto
  (los subagentes cargan las reglas del proyecto); se le dice que no la abra.
Resultado medido: primera llamada del orquestador 19,5 k → 12,7 k tokens; Food Vision 12,2 k → 7,7 k.

## 19. Notas de voz con Parakeet v3 en la CPU del servidor (23-11-2026)

Botón 🎤 en el chat, al estilo WhatsApp: mantener pulsado graba, soltar transcribe, deslizar a la izquierda cancela.
El texto vuelve a la caja para revisarlo (un "200 g" mal oído se corrige antes de registrar): nunca se envía solo.
- **Modelo:** `parakeet-tdt-0.6b-v3` int8 (NVIDIA, 25 idiomas europeos, detecta el idioma) con `sherpa-onnx-node`,
  en el proceso de la API. `decodeAsync` no bloquea el bucle de eventos; una transcripción a la vez.
- **En el servidor y no en el móvil:** el modelo pesa ~650 MB; en el navegador sería lento y gastaría batería, y los
  modelos que caben en un móvil (Whisper tiny) entienden peor el español. El audio no sale de la máquina y no cuesta API.
- **Detrás de una interfaz** (`SpeechToText`, `STT_DRIVER=sherpa|mock|off`), como las fotos. Sin modelo descargado la
  app arranca igual y la web oculta el micrófono. ffmpeg convierte webm/opus (Android) y mp4/aac (iPhone) a 16 kHz.
- Límites: 2 minutos y 8 MB por nota. Medido en el portátil (x86): 6 s de audio → 1,5 s de decodificación, texto exacto.

## 20. Logs para depurar de punta a punta y pestaña Evaluaciones (24-11-2026)

Fallos reales en el móvil (errores de red en el chat, notas de voz vacías) que no dejaban rastro útil.
- **Un id por acción:** la web genera un id por mensaje y por nota de voz y lo manda como `X-Request-Id`; la API lo usa
  como `reqId`. Pulsar ese id en Monitor → Aplicación junta lo que pasó en el móvil, en el servidor y en los agentes.
- **Logs del navegador** (`POST /api/client-log`): errores de JavaScript, fase del corte del chat (`send`/`stream`), red y
  visibilidad de la app en ese momento, y todo el ciclo del micrófono (permiso, formato, bytes, duración, resultado).
- **Servidor:** mensaje recibido, desconexión del navegador a mitad del turno (el turno sigue y se guarda), fallos de
  herramientas y del orquestador, y jueces que fallan (antes `.catch(() => undefined)`).
- **Notas de voz sin texto:** se mide el volumen (pico/RMS en dBFS) para distinguir "micrófono mudo" de "el modelo no
  entendió", y el audio se guarda 7 días para escucharlo desde Monitor.
- Logs persistentes: el panel se rellena desde `logs/app.log` al arrancar (un despliegue ya no los borra).
- **Corte de red en el chat:** el servidor acaba el turno aunque el móvil se desconecte. La web ya no muestra solo "error":
  consulta el historial hasta ver la respuesta, y si el mensaje no llegó lo devuelve a la caja para reenviarlo. Al
  reconectar el canal de avisos se refresca todo (antes se perdía la respuesta hasta recargar).
- **Mensajes duplicados:** el mensaje guardado llegaba por el canal de avisos mientras seguía la burbuja provisional; ahora
  los mensajes nuevos se ocultan hasta que acaba el turno.
- **Evaluaciones:** el orquestador, que hace casi todos los turnos, no tenía juez; por eso casi nunca había notas. Ahora sí
  (rúbrica `judges/orchestrator.md`), y cada veredicto trae una mejora concreta. Una config guardada sin el juez nuevo se
  completa con el modelo del juez del coach en vez de volver en silencio a los modelos por defecto.


## 21. Gramos de las fotos: medir el total antes de repartir, y medirlo con un banco de pruebas (24-11-2026)

Una sartén de verduras en una sola capa (~147 g) se registró como 498 g. De 9 correcciones de gramos en fotos, 8 eran a
la baja (lo real era el 54 % de lo estimado).
- **Banco de pruebas con verdad conocida** (`harness/evals/`): fotos de producción que el usuario corrigió, con su peso
  real. `npm run eval` mide el error de gramos, el coste y el tiempo, y permite comparar modelo y razonamiento del agente
  de fotos sin tocar la configuración. Medido antes de cambiar nada: Haiku con razonamiento bajo, Haiku alto y Sonnet
  fallaban igual (~145 % de error medio). **El problema era el método, no el modelo.**
- **Método nuevo** (skill `estimar-raciones`): referencia de tamaño obligatoria → superficie × grosor × densidad →
  total → reparto. Las raciones habituales pasan a ser un techo. food-vision devuelve `size_reference` y `total_grams`,
  y el orquestador dice al usuario qué referencia se usó.
- **Razonamiento por agente**: `effort` en el frontmatter (food-vision en `medium`). Antes heredaba el `low` del orquestador.
- **Frenos de cantidades** (`services/portions.ts`): reglas fijas que `log_meal` devuelve como avisos y quedan en los logs.
  No bloquean: el agente revisa o hace una pregunta opcional.
- **Precisión visible**: Monitor → Evaluaciones muestra, por semana, qué parte de las fotos se corrige y cuánto era lo real
  frente a lo estimado.
- **Juez de fotos**: estima su propio total con una referencia antes de mirar el del agente (antes daba por "plausible" el 3×).
- **Administrador**: cambiar o fusionar alimentos del catálogo común y activar reglas FOOD es solo del admin. Una regla
  FOOD aceptada por otro usuario se queda como PERSONAL. `Read` solo abre las fotos exactas del turno (antes, la carpeta
  del mes, compartida por todos los usuarios).


## 22. Revisión tras 3,5 días de uso real (26-11-2026)

Plan completo y evidencias en `docs/plan-mejoras-2026-11-26.html` (192 mensajes, 40 comidas, 3 usuarios).
- **La foto se analiza siempre, por código.** En 7 de 17 mensajes con foto + texto el orquestador no abrió la foto (registró
  "ketchup y mayonesa" e ignoró el sándwich). Ahora, si hay fotos, `chatTurn` lanza primero `food-vision` con el texto del
  mismo mensaje como especificación ("la foto manda, el texto matiza") y pasa su análisis al orquestador. El agente ya no
  puede saltarse la foto. Las fotos de mensajes de hace ≤10 min también le llegan, por si el usuario se refiere a ellas.
- **Alimentos que faltan → web, 3 fuentes, media por código.** Subagente `food-research` (el único con `WebSearch`/`WebFetch`;
  la regla "los agentes no tienen red" pasa a "solo food-research") + herramienta `save_researched_food`. La media la hace
  `services/research.ts`, que descarta fuentes incoherentes (kcal ≠ 4P+4C+9G), repetidas o atípicas; mínimo 2 válidas.
  Origen nuevo `RESEARCHED` con sus enlaces; va al **catálogo común** (decisión del usuario). Lo mismo filtra Open Food Facts.
- **Razonamiento adaptable con límite.** `planTurn` decide por código: texto sencillo `low` y 12 vueltas; foto, corrección,
  coach o varias comidas `medium` y 16-20 vueltas. Razonamiento adaptativo del SDK y tope de 0,25 $ por ejecución.
- **Día nutricional de 7:00 a 7:00** (decisión del usuario). Lo de madrugada cuenta para el día anterior y su minuto es
  1440 + minuto (01:30 → 1530) para ordenar tras la cena. Migración: `npm run dia:migrar -- --aplicar`.
- **Gráficas**: la de gramos superponía tres áreas translúcidas (la grasa, pintada la última, parecía la mayor). Ahora
  ambas apilan de verdad, cada una proporcional a su escala (g o kcal), con escalón de esquinas redondeadas y el valor del
  último escalón marcado. La barrita de la tarjeta de comida pasa a gramos.
- **Jueces** por turno: el 30 % al azar y siempre los turnos con foto o con algún fallo (antes el 100 %, 3× el coste de
  la app). El meta-juez acepta `agree`/`agrees`.
- **Menores**: `log_meal` no duplica una comida del mismo nombre en 3 h sin confirmación; deduce el tipo por la hora;
  ids mal copiados por el modelo se reparan si hay un único candidato a ≤2 letras; la tarjeta de una comida borrada ya
  no se pide en bucle (125 veces con 404).

## 2026-11-27 · Micrófono fiable y catálogo con fibra, sal y etiqueta

- **Notas vacías o inventadas.** Dos notas de 18 y 23 s volvieron vacías: llegaron en calidad de llamada (nada por
  encima de 4 kHz, casi seguro un Bluetooth) y Parakeet, por trozos, devolvía inglés inventado. Ahora: (1) la web abre
  a propósito el micro del teléfono si ve un Bluetooth (`lib/micStream.ts`); (2) el servidor no pasa al modelo un audio
  casi mudo, descarta muletillas e inglés (`isUnreliableText`: Parakeet v3 no deja fijar el idioma) y mide la caída
  entre bandas (`bandDropDb`) para decirle al usuario por qué salió vacía. Cada nota deja `bandDropDb` y el nombre
  del micro en el log: con eso se comprueba si el (1) funciona en su Samsung, que aquí no se ha podido probar.
- **Botón.** Un toque graba sin dedo y otro termina (mantener pulsado sigue valiendo): antes, soltar antes de que el
  micro arrancara (0,3-1 s) no hacía nada, y pasó 6 veces en 4 días. El micro se queda abierto 20 s tras una nota, se
  graban 250 ms de cola al soltar, `pointercancel` fija la grabación en vez de cortarla, y nada cambia de tamaño ni de
  sitio: ➤ va a la izquierda del micro para que este no salte al empezar a grabar con una foto adjunta.
- **Parakeet se queda en el servidor**: 10 s de audio en 0,85 s y 1-1,5 s de ida y vuelta por 4G. Un Whisper de
  reserva con español forzado queda como siguiente paso si siguen llegando notas ininteligibles.
- **Extras del catálogo** (fibra, azúcares, saturadas, sal): columnas opcionales en `FoodCatalog`; `null` = no se
  sabe. No se copian a `MealItem` ni a `DailySummary`: se suman al leer (`extrasFor`) con su **cobertura** (parte de
  las kcal con dato); por debajo del 85 % la cifra se enseña como mínimo («≥»). Referencias del día en
  `extraReferences` (fibra ≥ 25 g, saturadas < 10 % de las kcal, sal < 5 g); los azúcares no llevan (son totales).
- **Etiqueta de envasados** (ingredientes, alérgenos, trazas, NOVA) desde Open Food Facts. `log_meal` devuelve
  `label_allergens` y el orquestador avisa solo si chocan con las restricciones de la ficha. Los ya importados se
  rellenan con `npm run catalogo:off`. Vitaminas y minerales: pendiente de decidir (fase 3).

## 2026-11-28 · Bebidas con alcohol, tope de gasto por persona, vueltas máximas y copias completas

Sale de la auditoría del 28-11 (`docs/auditoria-2026-11-28.html`).

- **El alcohol cuenta en el filtro de coherencia** (`isCoherent`, `services/research.ts`): 7 kcal por gramo, y los
  gramos salen de la graduación (% vol × 0,789). Antes el filtro solo sumaba 4P+4C+9G y descartaba cerveza, vino y
  licores de Open Food Facts y de las fuentes web, que acababan entrando como estimación sin comprobar. El modelo
  aporta la graduación (`alcoholVol`); el cálculo lo hace el código. En Open Food Facts, si el producto está en la
  categoría de bebidas alcohólicas y no trae graduación, se deduce de las kcal que los macros no explican (máx. 80 %).
  La graduación no se guarda en el catálogo: solo sirve para validar. Las kcal guardadas ya la incluyen.
- **Tope de 1 $ por persona y día** (`DAILY_BUDGET_USD`, `usage.budgetStatus`; se probó primero con 0,5 $, pero un día
  normal ya ronda 0,55 $ antes de jueces): cuenta agentes, jueces y
  aprendizaje del día nutricional (7:00 a 7:00). Al llegar, `POST /api/chat` responde 429 con un mensaje claro y no
  guarda nada; el panel y las correcciones manuales siguen funcionando. Pasada la mitad se dejan de lanzar jueces
  para esa persona. Para poder contarlo, `AgentRun` guarda `userId` (sin clave ajena: el registro de gasto sobrevive
  al usuario). Descartado: contar por el mensaje de chat del turno, porque un turno que falla no deja mensaje y
  justo ese es el caso que hay que frenar.
- **Vueltas máximas con datos, no a ojo**: en 92 turnos medidos el orquestador usó como mucho 9 herramientas
  (mediana 2) y Food Vision 12 (mediana 8); ninguno se cortó por límite. Orquestador: sencillo 10, coach 12, foto y
  corrección 14, varias comidas 16 (antes 12/16/20/20). Aprendizaje 8 (antes 12). Food Vision (16) y jueces (6) se
  quedan: ya estaban ajustados a lo medido. Los subagentes no tenían tope propio: ahora `maxTurns` en su frontmatter
  (`food-research` 30, `nutrition-coach` 12).

## 2026-11-28 · Pestaña «Ajustes» y «lo de siempre»

Primeros dos pasos de `docs/propuesta-salud-integral.html`, aprobada por el usuario.

- **Chat · Hoy · Ajustes.** Modelos y Monitor dejan de ser pestañas y pasan a secciones de Ajustes (solo administrador),
  junto a la ficha (que sale del Dashboard), las comidas habituales y las raciones habituales. Así queda hueco para
  «Ejercicio» sin pasar de cuatro pestañas. «Hoy» conserva el id `dashboard`, y los enlaces antiguos `#models` y
  `#observability/turn/<id>` se traducen a `#settings/...` al leerlos (`lib/navLogic.ts`): los mensajes de chat y los
  logs ya guardados siguen abriendo su turno.
- **Comidas habituales sin tabla.** Se calculan del histórico al pedirlas (`services/usual.ts`): misma «firma»
  (conjunto de alimentos) ≥ 2 veces en 60 días; primero las de la franja horaria de ahora, luego frecuencia y recencia.
  Una tabla de favoritos habría que mantenerla a mano y se quedaría vieja; el histórico ya dice qué se repite. La firma
  ignora los gramos a propósito: el mismo café con 180 o 200 ml de leche es el mismo café.
- **Repetir no pasa por ningún modelo** (0 $ y al instante): `repeatMeal` copia alimentos y gramos **confirmados** de
  la vez más reciente con `logMeal` (misma transacción, mismo recálculo del día), con origen nuevo `REPEAT` para poder
  medir cuánto se usa y no mezclarlo con `MANUAL`. Idempotente por un id que genera la web en cada toque. La API deja en
  el chat «Lo de siempre: …» y la respuesta con la tarjeta, sin agentes ni `turnId`: el chat sigue siendo el diario
  completo y el orquestador lo ve en su historial.
- **Ración habitual = mediana**, por alimento, de los gramos confirmados en 90 días, con ≥ 3 registros. Mediana y no
  media para que un día raro no la mueva. Llega al agente como `usual_grams` en `search_food`, explicado en la
  descripción de la herramienta: no se tocan prompts ni skills, así que no exige pasar el eval. Por ahora es de solo
  lectura en Ajustes (la propuesta habla de «editable»: queda pendiente; se corrige sola corrigiendo comidas).

## 2026-11-28 · Ejercicio: backend (catálogo, sesiones, rutina y balance del día)

Pasos 3 y 4 de `docs/propuesta-salud-integral.html`, parte de servidor. El ejercicio recorre el mismo camino que la
comida: catálogo propio → el agente identifica qué y cuánto → el código calcula → PostgreSQL.

- **Solo ejercicio HECHO** (regla 4). Una rutina (`Routine`) es una plantilla y no cuenta nada; cuenta la sesión
  (`Workout`) contada por chat o confirmada con un toque. Confirmar la rutina de hoy no llama a ningún modelo: registra
  lo que toca y aún no está hecho como sesión `ROUTINE`, idempotente por día, y deja en el chat el par de mensajes con
  su tarjeta, igual que «lo de siempre». «Hecho» = ese ejercicio ya aparece en una sesión del día, así lo contado por
  chat no se duplica al confirmar.
- **kcal por fórmula fija y en neto** (`services/exercise.ts`): (MET − 1) × kg × horas. En neto (por encima del
  reposo) para poder sumarlo al gasto base sin contar dos veces las horas que dura. En series × repeticiones: tiempo
  activo (series × reps × 3 s; 1 s en isométricos, donde las «reps» son segundos) a la intensidad del ejercicio más
  los descansos ((series − 1) × 60 s) a MET 2. Así una hora de boxeo sale unas quince veces más que tres series de
  flexiones: las series cuentan para el músculo, el cardio para las calorías. La carga levantada no entra (no hay
  fórmula fiable y sencilla). Peso: el último anotado; sin ninguno, 70 kg y `weightAssumed: true`. La sesión guarda el
  peso usado y las correcciones recalculan con él, para que corregir una cifra no mueva el resto.
- **MET orientativos** del Compendium of Physical Activities (2011), sembrados en `database/prisma/exercises.ts`
  (48 ejercicios). Si un ejercicio no está, el modelo aporta nombre, tipo, MET y músculos; el MET se acota a 1,5-16 y
  queda como `ESTIMATED`. Nunca aporta calorías.
- **Músculos: lista cerrada de 13** en `shared/exercise.ts`, con principales y de apoyo por ejercicio. Reparto
  semanal: 1 por serie al principal y 0,5 al de apoyo; minutos de cardio aparte; el «menos trabajado» es el de menos
  series (ninguno si no hubo series).
- **El ejercicio sube el objetivo de kcal del día a la MITAD** (`EXERCISE_GOAL_SHARE = 0,5`): las estimaciones de
  gasto tienden a pasarse, y devolverse el 100 % se come el déficit de quien quiere perder. Solo kcal; los macros no
  cambian. `DayDTO.goal` sigue siendo el objetivo base guardado (no se cambia su significado) y el del día va en
  `DayDTO.goalAdjusted`. El resumen por rango (`DailySummary`) no se ha tocado.
- **Balance del día** (`DayDTO.energy`): comido, basal (Mifflin-St Jeor), movimiento diario (basal × (factor − 1)),
  ejercicio, gasto total y balance (comido − gasto). Con la ficha incompleta no se inventa: los campos van a `null`
  y `missing` dice qué falta.
- **No contar el ejercicio dos veces**: el nivel de actividad de la ficha pasa a describir solo el día a día (trabajo,
  caminar), sin deporte. No se han cambiado valores, factores ni objetivos guardados de nadie: solo los textos
  (`ACTIVITY_LABEL` en `shared`, comentario del enum, descripción de `update_profile`). Quien eligió su nivel contando
  el deporte debería revisarlo: el selector de la web tiene que explicarlo.
- **Proteína sugerida por kilo de peso** (2,0 g/kg perder · 1,6 mantener · 1,8 ganar), grasa 27 % de las kcal y el
  resto hidratos, de modo que las kcal cuadran. Es solo la sugerencia: no toca objetivos guardados.
- **Una rutina por usuario** (`Routine.userId` único) que se guarda entera. Varias rutinas con una activa sería una
  tabla más y un selector que hoy nadie necesita.
- Pendiente: quitar una sola entrada de una sesión, confirmar solo parte de la rutina, y el eval de los prompts
  (se han tocado `orchestrator.md`, el `CLAUDE.md` del workspace y hay una skill nueva).

## 2026-11-28 · Calidad de la dieta: contadores semanales por etiquetas y seis micronutrientes

Sigue la propuesta aprobada (`docs/propuesta-salud-integral.html`, «Medir solo lo que se puede medir bien»). Todo lo
calcula `services/quality.ts`, sin LLM; la web solo pinta `GET /api/quality/week`.

- **Etiquetas en lista cerrada** (`FOOD_TAGS` en `shared/quality.ts`): `FRUIT_VEG`, `LEGUME`, `WHOLE_GRAIN`,
  `NUTS_SEEDS`, `OILY_FISH`, `FERMENTED`, `ALCOHOL`. Se guardan en `FoodCatalog.tags` (`text[]`).
- **La variedad vegetal no es una etiqueta `PLANT`, es la lista `FoodCatalog.plants`** (qué plantas lleva el alimento).
  Contar alimentos con etiqueta habría contado «Tomate» y «Tomate (marca X)» como dos plantas y un gazpacho como una.
  Así el contador es de plantas distintas de verdad: el gazpacho suma tomate, pimiento, pepino y ajo.
- **`tagsReviewed` distingue «sin etiquetas» de «sin revisar».** Un pollo revisado no tiene etiquetas y cuenta como
  dato; un alimento cuyo nombre no dice nada reconocible queda sin revisar y baja la cobertura. Sin esto, todo
  alimento sin etiquetar parecería «cero plantas» con una seguridad que no hay.
- **Tres vías de etiquetado**: (1) catálogo base, a mano en la semilla (`QUALITY` en `seed.ts`); (2) todo lo demás,
  por palabras clave del nombre (`services/foodTags.ts`, puro), al crear el alimento y con
  `npm run catalogo:etiquetas` para los que ya había; (3) NOVA: el de Open Food Facts, y en la semilla para el
  catálogo base. El script es idempotente y no toca lo ya revisado, así que **la semilla va antes que el script**.
- **Etiquetado conservador: ante la duda, no etiquetar.** Un derivado no es la planta («leche de almendras», «zumo de
  naranja», «yogur sabor fresa», «atún en aceite de oliva»): tras esas palabras se ignoran hasta 3 palabras o hasta un
  «con»/«y». En un plato solo da etiqueta de grupo la primera planta, y solo si no va detrás de otro ingrediente
  principal («pollo con verduras» no es una ración de verdura; «arroz con tomate» suma el tomate a la variedad pero no
  a las raciones). Preferimos quedarnos cortos a inflar los contadores.
- **Qué cuenta como planta**: verduras, frutas, legumbres, cereales integrales, frutos secos, semillas, hierbas y
  especias, patata y aceitunas. No cuentan cereales refinados, aceite, café ni zumo. **Fruta y verdura** (ración de
  80 g, referencia 5 al día, OMS): no cuentan la patata, el zumo ni las aceitunas. **Pescado azul** por especie (el atún
  en lata incluido). **Fermentados**: yogur, kéfir, quesos curados, chucrut, kimchi, miso…; el queso fresco, la
  mozzarella y el pan no.
- **Contadores**: plantas distintas (objetivo 30 a la semana, American Gut Project, McDonald et al. 2018); fermentados
  = veces que aparece uno; legumbres y pescado azul = comidas que los llevan; ultraprocesados = % de las kcal de la
  semana con NOVA 4 (Monteiro et al.); alcohol = unidades de 10 g de alcohol puro (unidad de bebida estándar en España).
- **Graduación en columna propia** (`FoodCatalog.alcoholVol`). Hasta ahora solo servía para comprobar que las kcal
  cuadraban y no se guardaba. Ahora se guarda al crear (declarada por el agente, por las fuentes o por OFF) y, si una
  bebida con alcohol no la trae, se deduce de las kcal que sus macros no explican. Una bebida sin graduación no se
  cuenta y baja la cobertura del alcohol.
- **Micronutrientes: hierro, calcio, B12, vitamina D, potasio y magnesio** por 100 g, en columnas opcionales. Para el
  catálogo base, valores de tablas de composición (USDA FoodData Central / BEDCA), redondeados y orientativos; `null`
  donde no hay un valor de tabla fiable (platos compuestos, productos que según la marca van enriquecidos o no).
  De Open Food Facts se importan cuando el producto los trae: OFF los da en **gramos** por 100 g y se pasan a mg / µg,
  con un tope por nutriente para descartar productos subidos con las unidades mal. Los alimentos estimados o
  investigados no aportan micronutrientes: bajan la cobertura, que es lo honesto.
- **Se enseñan como media diaria de la semana frente al valor de referencia de nutrientes de la UE** (Reglamento (UE)
  n.º 1169/2011, anexo XIII: hierro 14 mg, calcio 800 mg, B12 2,5 µg, vitamina D 5 µg, potasio 2000 mg, magnesio
  375 mg; `MICRO_REFERENCE`). Es la referencia de las etiquetas, igual para todos: no es una pauta personal. Solo en
  la tarjeta semanal, plegados; no van en la vista diaria ni en las tarjetas de comida.
- **Todo indicador lleva su cobertura**, con el criterio de los extras: parte de las kcal comidas que viene de
  alimentos con ese dato. Por debajo de 0,85 (`COVERAGE_COMPLETE`, el mismo umbral que ya usaban los extras) el DTO
  marca `atLeast` y la cifra se pinta como «≥». El «≥» lo decide el backend, no la web.
- **El coach lo lee por `get_history`** (campo `week_quality`), sin herramienta nueva ni cambios en prompts o skills:
  la descripción de la herramienta explica el campo y que un mínimo no se presenta como carencia.
- Sin semáforos ni consejos médicos en la tarjeta: cifra, referencia y cobertura.
- Limitaciones conocidas: el etiquetado solo mira el nombre (el catálogo no guarda categoría); el NOVA falta en los
  alimentos estimados, investigados y del usuario (el % de ultraprocesados sale entonces como mínimo); renombrar un
  alimento no lo vuelve a etiquetar; un alimento revisado solo se cambia desde la base de datos; los valores de
  micronutrientes de la semilla están escritos de memoria de las tablas y conviene contrastarlos antes de fiarse.

## 2026-11-28 · Ejercicio «premium»: apuntar desde la web, niveles de carga y animaciones propias

- **Se puede apuntar ejercicio sin pasar por el chat.** Panel «Añadir ejercicio» en dos pasos (elegir, cuánto) que encadena
  varios y guarda una sesión `MANUAL`. Solo ejercicios del catálogo: crear uno nuevo exige estimar MET y músculos, que es
  trabajo del modelo, así que el panel remite al chat («¿No lo encuentras? Díselo al chat»).
- **Vista previa en el servidor** (`POST /api/exercise/preview`): mientras se mueven los controles, kcal y músculos los
  calcula `services` con el mismo código que al guardar. La web espera 220 ms entre toques y conserva el dato anterior
  mientras llega el nuevo. Se mantiene la regla de que la web no calcula.
- **Nivel de carga 0-3 por músculo, decidido en el backend** (`levels`), contrato fijo para el día, la semana y la vista
  previa. Umbrales: día 3 y 6 series equivalentes; semana 5 y 10 (la «zona orientativa» 10-20 empieza donde el nivel 3).
  Para el color, 10 min de cardio cuentan como una serie; ese cambio NO entra en las series semanales que se enseñan
  como cifra, que siguen siendo solo de fuerza.
- **El cuerpo se pinta por un único componente** (`BodyFigure`), que hoy delega en la figura 2D. El cuerpo 3D lo hace
  otro trabajo y se enchufa ahí; la figura 2D queda como reserva, miniatura y vía accesible.
- **Deshacer en vez de confirmar.** Se quitaron los `confirm()`. Borrar una sesión ya era marcarla, así que deshacer es
  `POST /workouts/:id/restore`; quitar la última entrada borra la sesión y se deshace igual; quitar una entrada entre
  varias se deshace volviéndola a añadir (cambia su id y pasa al final); borrar la rutina se deshace volviéndola a guardar.
- **«Lo que sueles hacer» sin tabla nueva**: se saca de las sesiones de los últimos 90 días, con la última cantidad, que
  es el valor por defecto de los controles.
- **Los «vídeos» son animaciones propias**, sin dependencias ni ficheros de vídeo: un esqueleto de perfil con poses
  resueltas por cinemática inversa, muestreadas y emitidas como `@keyframes` CSS. Hechas 11: flexión, sentadilla, plancha,
  zancada, dominada, press de hombros, curl, remo, puente de glúteo, crunch y jab-cross. El burpee no se hizo. La
  asociación va por nombre normalizado en `shared` (`animationFor`), sin columna nueva ni migración; a cambio, renombrar
  un ejercicio del catálogo le quita la animación.
- **Las escrituras de Ejercicio revalidan al terminar** (`sendExercise`), además del aviso por `/api/events`: en las pruebas
  el aviso llegaba a veces tarde y la pantalla tardaba en reflejar el cambio. Anotar el peso refresca también el día de ejercicio.
- Limitaciones conocidas: las sesiones ya guardadas no se recalculan al anotar el peso después; las animaciones son
  esquemáticas (un muñeco, no una persona); el editor de rutina no reordena ejercicios.

## 2026-11-28 · Ejercicio: correcciones tras los jueces de uso y visual

- **El botón de añadir no se esconde nunca**, ni en el primer uso, y el panel abre sin teclado (sin foco en táctil), con el
  catálogo ya pedido y de alto estable. Flexiones 3 × 15 son 4 toques; repetir lo último, 3.
- **Una sola escala de intensidad**: Sin trabajar · Ligero · Medio · Intenso, la misma rampa `--m0…--m3` en el cuerpo 3D, el
  plano, las barras de la semana y las animaciones. Los niveles los sigue decidiendo la API.
- **Anotar el peso recalcula las sesiones de ESE día hechas con los 70 kg supuestos** (`users.recalcAssumedWorkouts`). Las de
  otros días y las calculadas con un peso anotado no se tocan: corregir sigue usando el peso de la sesión.
- **Animaciones: menos y creíbles.** Quedan 7; se retiran dominadas, remo, puente y abdominales (`animationFor` → `null`),
  que no se sostenían con un muñeco de perfil. Mejor ninguna animación que una que enseña mal el gesto.
- **El día de la pestaña es el más reciente entre `/api/meta` y lo que devuelve el servidor** (`effectiveToday`): tras las
  7:00 la cabecera y la rutina no pueden hablar de días distintos. Se arregla en la web para no tocar servicios.
- **«Error interno» no llega a la persona**: vista previa y catálogo reintentan solos y el mensaje dice qué no se pudo hacer.
  El origen visto en pruebas era la base de datos sin responder con la máquina cargada, no la pestaña.

## 2026-11-28 · Rigor del backend: carreras, topes, fechas y etiquetado

Arreglos tras la pasada de un juez de rigor (peticiones gemelas lanzadas a la vez y valores límite).

- **La idempotencia aguanta llamadas simultáneas.** Mirar si ya existe el `clientRequestId` y crear después no basta: cinco
  peticiones a la vez no se ven entre sí y cuatro chocaban con la clave única (500). Ahora la que choca (P2002) devuelve la
  ya creada. `logWorkoutResult` / `logMealResult` dicen si ESA llamada creó (`created`), y de ese dato —no de una lectura
  previa— depende que los dos mensajes del chat de la rutina y de «lo de siempre» se guarden una sola vez.
- **Las escrituras sobre una sesión van de una en una.** Añadir, corregir y quitar una entrada leen y escriben en una
  transacción con la fila de la sesión bloqueada (`SELECT … FOR UPDATE`): dos correcciones a la vez se aplican las dos y
  dos borrados a la vez no dejan una sesión viva sin ejercicios (el segundo ve que solo queda uno y borra la sesión con
  él dentro, para poder deshacer). Por si quedaran datos antiguos, ninguna lectura devuelve una sesión sin entradas.
- **Transacciones con más margen** (`maxWait` 10 s, `timeout` 15 s en el cliente Prisma): con los 2 s por defecto, una
  ráfaga con el pool de conexiones frío fallaba con «Unable to start a transaction» antes de llegar a la base de datos.
- **Topes de cantidad en dos capas.** El esquema acota lo grueso (480 min, 30 series, 300 repeticiones). Lo fino va en
  `services/exercise.ts` porque depende de los segundos por repetición de cada ejercicio: duración equivalente ≤ 8 h por
  ejercicio y ≤ 12 h por sesión, también al añadir o alargar (acortar siempre se puede). Se aplica igual a la vista
  previa y a los ejercicios de la rutina. Es un `RangeError` → 400 con el mensaje para la persona.
- **La vista previa al añadir a una sesión usa el peso de esa sesión** (`workoutId` opcional), que es con el que se
  guarda: antes enseñaba 450 kcal y guardaba 315.
- **Recuperar una rutina borrada da 409** si ese día ya hay otra rutina confirmada viva (se volvió a confirmar tras
  borrarla): si no, el día contaría la rutina dos veces. Las sesiones manuales o contadas se recuperan siempre.
- **Una fecha tiene que existir**, no solo tener el formato: `DateSchema` rechaza «2026-02-31» con un 400 en español.
- **`log_workout` acota `performed_at` como la sesión manual** (nunca futuro, como mucho 6 días atrás), con un error
  escrito para que el modelo rectifique. Se comprueba en la herramienta y no en `logWorkout`, que sigue sirviendo a scripts y tests.
- **Etiquetado.** Límite de palabra también por la derecha en los derivados («aguacate» ≠ «agua»); los refrescos de marca
  no son su fruta; «integral» solo cuenta junto a un cereal; el alcohol y el fermentado que son ingrediente de un
  elaborado no cuentan («salsa de vino», «levadura de cerveza», «cóctel de gambas», «helado de yogur») —las bebidas no
  son elaborados: «té kombucha» sigue siendo kombucha—; y entran los nombres de bar («caña», «tercio», «quinto», «clara
  con limón»). «Caña» no cuenta si es «de algo» o «algo de caña» (lomo, azúcar, miel).
- **`npm run catalogo:etiquetas -- --rehacer`** repasa lo ya etiquetado cuando cambian las reglas. No toca el catálogo
  base (`source: CATALOG`, etiquetado a mano en la semilla), solo escribe lo que cambia y deja como estaba lo que no
  reconoce. Límite conocido: un alimento base que alguien corrigió (pasa a `USER`/`RESEARCHED`) conserva las etiquetas de
  la semilla solo mientras el etiquetador diga lo mismo; no hay columna que distinga «a mano» de «automático».
- **El despliegue relanza la semilla y el etiquetado** (sin `--rehacer`): los dos son idempotentes y así no hay pasos
  manuales que olvidar tras una migración.

## Más movimientos animados (28-11-2026, tarde)

- **De 7 a 19 animaciones**, a petición del usuario: dominada, plancha lateral, superman, press de banca (barra y mancuernas),
  comba, HIIT y las sentadillas goblet, con barra, búlgara, con salto y con press. Siguen siendo la figura de perfil con
  cinemática inversa; no hay vídeo.
- **La dominada vuelve.** Se retiró por poco creíble; la nueva cuelga de una barra con poste, empieza con el brazo estirado y
  acaba con la barbilla por encima (lo comprueba un test). Para que quepa, el lienzo admite coordenadas por encima de 0
  (`STAGE.top`) y encuadres más anchos (`STAGE.maxWidth`): la figura sale algo más pequeña en esos movimientos.
- **HIIT no es un gesto**, es un formato. Se enseña un ejemplo (rodillas arriba) y sus claves lo dicen, en vez de fingir un
  movimiento único.
- **De perfil no todo se distingue.** La sentadilla sumo comparte la animación de la normal (la apertura de piernas no se ve
  de lado) y la plancha lateral se dibuja sobre el brazo estirado, que de perfil se lee mejor que sobre el codo.
- **Cuatro ejercicios nuevos en el catálogo base**: sentadilla sumo, búlgara, con salto y «Sentadilla con press (thruster)»
  (MET 6,0, el de pesas vigoroso: el Compendium no lo trae). La barra con discos se ve de canto: un disco.

## 2026-11-28 · Avisos al móvil, uso sin conexión, suplementos, sueño y coach de entrenamiento

- **Avisos con Web Push (VAPID), sin servicio de terceros.** Las claves se generan con `npm run push:claves` y van en el
  `.env` del backend (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`). Sin ellas la app funciona igual y la web
  dice que los avisos no están disponibles. El envío va tras la interfaz `PushSender` (los tests usan uno simulado).
- **Quién decide que toca avisar es el código**, no un modelo: `services/reminders.ts` (`dueReminders`, puro). Cuatro avisos:
  objetivo de kcal del día superado (el ajustado por ejercicio, no un 2000 fijo) y desayuno, comida y cena sin apuntar a
  la hora que elija cada persona (de fábrica 12:00, 17:00 y 23:00). Cuenta como hecha la comida con su tipo o cualquier
  registro en su franja (antes de las 12, de 12 en adelante, de 19 en adelante).
- **Como mucho uno de cada tipo por persona y día nutricional**: se apunta en `ReminderSent` (clave única) ANTES de enviar,
  así dos pasadas a la vez no duplican. Si el servidor estuvo parado más de 3 horas, el aviso ya no se manda.
- **El reloj vive dentro de la API** (una pasada cada 5 minutos en `server.ts`), no en un cron externo: un proceso menos
  que desplegar. Con más de una réplica seguiría sin duplicar por la clave única.
- **Sin conexión solo se LEE.** El service worker (`public/sw.js`) guarda con «red primero» la página, los estáticos y una
  lista cerrada de lecturas (`DATA_PATHS`); las fotos, «caché primero» con tope de 80. Registrar necesita red: no hay cola
  de escrituras pendientes, porque registrar pasa por el modelo. Al cerrar sesión se borra la copia.
- **iPhone:** los avisos solo existen con la app instalada en la pantalla de inicio (`pushSupport` → `needs-install`).
- **Carga por músculo con periodo** (`7d`, `week`, `30d`, `month`): los umbrales de nivel y la zona orientativa se escalan
  por semanas (`periodWeeks`, nunca menos de una) y cada periodo se compara con el anterior equivalente (`previousSets`).
- **Proteína según el entrenamiento:** +0,2 g por kilo sobre la de la meta si hay fuerza 2 o más días por semana de media
  en 14 días (`profile.proteinPerKg`). Solo cambia el objetivo SUGERIDO; el vigente lo sigue aceptando o editando la persona.
- **Suplementos: lista cerrada** (`SUPPLEMENTS`), una fila por día y suplemento. No entran en los macros.
- **Sueño: horas por noche, a mano o por el chat**, fechado el día en que te levantas. Sin fases ni calidad.
- **Coach de entrenamiento:** skill `coaching-entrenamiento` + herramienta `get_training_week` (solo del coach), que lo da
  todo calculado (`services/training.ts`). `log_supplement` y `log_sleep` son del orquestador.
- **Reloj inteligente: no se conecta todavía.** Una PWA no puede leer Health Connect ni HealthKit; las vías son una app
  nativa (ver `PLAN_ANDROID.md`) o la nube del fabricante por OAuth (Strava, Fitbit, Garmin). Pendiente de saber qué reloj.
- **Examen (28-11):** tres turnos reales con un usuario de prueba (entrenamiento, creatina + sueño, una comida). Notas del
  juez: coach 6,5; orquestador 8 y 8 al registrar. Al orquestador le puso un 2 en el turno delegado al coach porque el juez
  no ve las herramientas del subagente y cree que las cifras son inventadas: fallo del juez, pendiente. El examen de fotos
  no se repitió (Food Vision no se ha tocado).

## 2026-11-28 · Auditoría del gasto: la app decía 5 $ y Anthropic 10 $

- **El precio por ejecución estaba bien.** Recalculando los tokens guardados a precio de lista sale el mismo coste que da
  el SDK (`total_cost_usd`) al cuarto decimal, en Haiku y en Sonnet. No había error de tarifas ni de conteo de tokens.
- **El hueco era de alcance:** producción tenía apuntados 4,65 $ y el portátil otros 4,33 $ (pruebas y evals contra la
  misma cuenta de Anthropic, guardados solo en la base de datos local). Cada app enseña únicamente su base de datos.
  Decisión pendiente del usuario: una clave de API por entorno, para que la consola de Anthropic lo separe igual.
- **Fugas cerradas en el código:** (1) una ejecución que moría sin `result` del SDK se apuntaba a 0 $; ahora suma sus
  llamadas ya cobradas (`settleFromCalls`, un mínimo a precio de lista); (2) `catalogo:investigar` gastaba sin dejar fila
  `AgentRun`; (3) el ajuste al total del SDK dividía por cero si no había desglose; (4) `estimateCostUsd` daba 0 con un id
  de modelo con fecha.
- **Lo que sigue sin cuadrar al céntimo:** el plan B valora las escrituras de caché a 5 minutos y Haiku a su tramo de
  menos de 100 000 tokens; solo afecta a ejecuciones cortadas.

## 2026-11-28 · Del músculo tocado a sus mejores ejercicios

Sale de la maqueta `docs/maqueta-musculo-ejercicios.html` (tres propuestas); el usuario aceptó las recomendadas.

- **Tarjeta bajo el cuerpo (propuesta A) y ficha detrás (C).** Tocar un músculo enseña debajo sus tres mejores ejercicios;
  «Ver todo sobre este músculo» abre la ficha (carga frente a la zona orientativa, última vez, cinco ejercicios y filtro
  por sitio). El globo sobre el cuerpo (B) se descartó: tapa lo que se está mirando y con el 3D girando es frágil.
- **El orden lo decide el servidor, no la IA ni la web** (`rankForMuscle` en `services/exercise.ts`,
  `GET /api/exercise/muscle/:muscle`). Solo entran los ejercicios que tienen ese músculo de PRINCIPAL. Pesos: lo que ya
  haces (4) · material que usas en tus últimos 90 días, o peso corporal si no hay historial (2) · tiene animación (1).
  Cada fila dice el motivo: «Lo sueles hacer» o «Principal».
- **Añadir de un toque.** Si ya lo has hecho, el botón lleva tu última cantidad y crea la sesión sin abrir el panel, con
  «Deshacer» 10 s (como el resto de la sección). Si nunca lo has hecho no se inventa cantidad: abre el paso de cantidades.
- **Músculo olvidado: dato, no consejo.** Se dice cuándo fue la última vez («Hace 9 días que no lo trabajas» a partir de
  una semana). No hay aviso al móvil ni recomendación: la app no opina.

## 2026-11-28 · Partes de cada músculo, cuello y estiramientos

Pedido por el usuario tras validar un borrador (`docs/maqueta-subgrupos-musculares.html`).

- **Partes solo donde aportan, y de momento en cuatro músculos:** pecho (superior, medio, inferior), hombros (anterior,
  lateral, posterior), glúteos (mayor; medio y menor juntos, porque se trabajan con los mismos ejercicios) y cuello
  (delante, lados, detrás). `MUSCLE_PARTS` en `shared`; ampliar a otro músculo es una línea ahí, su dibujo en
  `partShapes.ts` y etiquetar sus ejercicios.
- **Una columna, no una tabla:** `ExerciseCatalog.parts` (lista de ids «pecho.superior»). Todo es aditivo: las sesiones
  guardadas no se tocan y el total del músculo se calcula igual que antes.
- **Un ejercicio que no nombra parte trabaja el músculo entero y no suma a ninguna parte.** Por eso las partes pueden
  sumar menos que el músculo. Repartirlo a partes iguales habría inventado un dato.
- **La carga por parte es de los últimos 7 días, fija,** aunque el cuerpo esté en «Este día» u otro periodo: la tarjeta
  lo dice («Series de los últimos 7 días»). Un solo criterio es más fácil de leer que un número que cambia con el conmutador.
- **Las partes se eligen en la tarjeta, no sobre el cuerpo 3D:** en el móvil son demasiado pequeñas para acertar con el
  dedo. El dibujo ampliado es esquemático (dibujo propio), y los botones son el control de verdad.
- **Cuello, músculo 14.** En el 3D son dos relieves que ya existían (esternocleidomastoideo y la subida del trapecio a
  la nuca, que deja de contar como trapecio). Va el último de `MUSCLES` para no mover el orden de los otros 13.
- **Un estiramiento es un ejercicio del catálogo con `stretch = true`,** no un tipo nuevo: se apunta en series ×
  segundos como un isométrico y gasta sus kcal (2,3 MET, «stretching, mild» del Compendium). **No es carga:** no suma
  series, no pinta el cuerpo, no cuenta como «última vez», ni como día de fuerza para la proteína, ni como progreso.
  Así no hizo falta tocar el enum que ven los agentes.
- **Sobre el dolor, la app no opina:** enseña los estiramientos del músculo y una nota («sin rebotes ni dolor»). No
  diagnostica ni recomienda según lo que duela.
- **Pendiente a propósito:** que el coach hable por partes (su herramienta no las recibe todavía; cambiarla exige pasar
  el examen) y las animaciones de los ejercicios nuevos.
- **Tras dos rondas de jueces (UX, visual, claridad, relevancia y rigor):**
  - *Orden de las sugerencias:* ya hecho 8 · material que usa 5 · es su único músculo principal 4 · animación 1. Lo que la
    persona ya hace sigue delante; detrás, lo mejor de cada parte que eso no cubra, empezando por la menos trabajada
    (`coverParts`). El cardio no sale en «Fortalecer» salvo que ya lo haga (`strengthFirst`).
  - *El cuello no se señala como carencia* (`OPTIONAL_MUSCLES`): casi nadie lo entrena aparte y saldría siempre como
    «lo menos trabajado». Sus isométricos empiezan en 3 × 10 s con un aviso de prudencia, no en los 30 s de una plancha.
  - *Estirar no es entrenar en ningún resumen:* ni series, ni color, ni día de fuerza, ni sesión, ni minutos de cardio, ni
    progreso. El agente puede marcar `stretch` al estimar un estiramiento que no esté en el catálogo.
  - *Las partes no suman lo del músculo:* un ejercicio sin partes solo cuenta para el total y uno con dos partes cuenta
    entero para cada una.
  - *Qué estiramientos se ven con una parte elegida lo decide la web* (`stretchesOfPart`): es un filtro de lo que ya
    mandó el servidor, no un cálculo; si la parte no tiene ninguno propio se enseñan los demás y se dice.
  - *Lo elegido se marca con tinta y ✓, nunca con rojo*, en la tarjeta, el buscador y la ficha: el rojo es carga.

## 2026-11-28 · Cuánto trabaja cada músculo en un ejercicio, y cómo se reparte entre sus partes

Petición: «en las flexiones aparece como que trabaja todos los músculos igual, ligero, cuando obviamente el tríceps y
el pecho se trabajan más que el hombro y los abdominales», y que cada ejercicio diga en qué proporción trabaja los subgrupos.

- **Dos cosas distintas que antes se pintaban igual.** La *carga* (series acumuladas en el día o la semana) no cambia:
  una serie cuenta entera para el principal y media para el de apoyo, y de ahí salen los niveles ligero / medio / intenso.
  Lo nuevo es el *reparto del esfuerzo* de un ejercicio (`ExerciseDTO.focus`): cuánto trabaja cada músculo comparado con
  el que más (100 %) y su nivel «mucho / bastante / algo». Con 2 × 10 flexiones la carga da «ligero» en los cuatro
  músculos, y es correcto; lo que se quería ver al elegir un ejercicio es el reparto, así que el panel de añadir, la
  ficha «Cómo se hace» y las miniaturas pintan ahora `focus`.
- **De dónde sale: del orden en el catálogo, no de un modelo.** Los músculos de cada ejercicio están guardados por orden
  de importancia. Principales: 100 · 85 · 70 %; de apoyo: 50 · 40 · 30 · 25 %. Sin columna nueva ni migración; un
  ejercicio estimado por el chat usa el orden que dio el agente. Es orientativo, como los MET.
- **Partes:** lo que el ejercicio nombra se lleva la mayor parte (una parte 65 %; dos, 50 y 35 %) y el resto se reparte
  como en un gesto normal de ese músculo (`DEFAULT_PART_SHARE`: pecho 25 / 50 / 25, hombro 50 / 30 / 20, glúteo 75 / 25).
  Siempre suman 100.
- **No se tocó la carga por series** aunque el reparto invitaba a ponderarla: la zona orientativa (10-20 series por
  músculo y semana) está definida contando series enteras y medias; ponderar la dejaría sin referencia.
- **Con una parte elegida**, el orden lo da el servidor (`partOrder`): lo que ya haces y, después, lo que más esfuerzo le
  dedica a esa parte. El buscador también filtra por parte.
- **Detalles que se abren y se cierran**, nunca empujan lo de debajo: el del músculo sale por encima (`MuscleTip`) y el
  de la parte dentro de la tarjeta. Efectos (`.vol`, `.pop`, `.bar-grow`, `.part-on`) en `globals.css`, todos anulados
  con `prefers-reduced-motion`.

**Repaso tras la vuelta de jueces (entrenador y diseño):**

- **El orden del catálogo es un dato, y ahora está protegido.** 17 ejercicios reordenados con criterio de entrenador (burpees: piernas
  antes que pecho; remos con trapecio y deltoides posterior; peso muerto con glúteo y lumbares delante; correr con gemelos primero…).
  Un test fija casos ancla y que todo el catálogo dé un reparto válido. Cambiar el orden mueve también la carga por series.
- **Una parte nombrada se lleva el 65 %, no el 75 %:** en un compuesto (press inclinado) el resto del músculo sigue trabajando.
- **Los ejercicios que estima el chat conservan el orden que da el agente** (`orderedMuscles`), antes se reordenaban y perdían la
  importancia. Los ya guardados no se recuperan. La descripción de la herramienta aún no pide ese orden: tocarla exige pasar el eval.
- **Un estiramiento nunca pinta «mucho»** en la vista previa, y sin músculo principal (yoga) el que más trabaja llena la barra.
- **La parte elegida se resalta con luz, no con borde negro:** se eleva, brilla y conserva su color real (0 series = gris); las demás
  se apagan sin perder su dato. La elección vive en `ExerciseView` y la comparten la tarjeta y el detalle desplegable del músculo,
  cuyas filas de partes ya se pueden tocar. El detalle abierto lleva un velo que lo cierra al tocar fuera.
- **El reparto llega a las listas:** cada fila del buscador enseña sus tres músculos con barrita, y con una parte filtrada, cuánto le dedica.

**Zoom del músculo sobre el cuerpo (petición del usuario):**

- Al tocar un músculo con partes (pecho, hombros, glúteos, cuello) el cuerpo se desenfoca y **encima crece su dibujo ampliado**
  (`MuscleZoom`), con cada parte pintada según sus series de 7 días. Las partes se eligen ahí mismo y la tarjeta de debajo cambia
  sus ejercicios. «Cuerpo entero» vuelve a la figura; tocar otra vez el músculo reabre el zoom. La tarjeta ya no repite el dibujo:
  conserva los botones de parte, que son el control para teclado y lector de pantalla.
- **Un solo dibujo de partes** (`PartDiagram`) para el zoom y para la ficha de cada ejercicio, donde se pinta según lo que el
  ejercicio le dedica a cada parte (≥ 45 % intenso, ≥ 20 % medio, resto suave) con su cifra.
- **Reparto por partes afinado:** un aislamiento (un principal y como mucho un apoyo) concentra el 80 % en la parte nombrada; un
  compuesto, el 65 %; y una parte nombrada nunca recibe menos que su reparto normal más un margen (centro del glúteo: 87 %).
- La parte elegida brilla con el color de su carga: una parte sin trabajar no brilla en rojo.

**Las partes, en el propio cuerpo 3D (petición del usuario: «zoom detalle en el mismo modelo, con etiquetas»):**

- Al tocar un músculo con partes el visor ya volaba a encuadrarlo; ahora **el propio músculo se divide en franjas pintadas
  según la carga de cada parte** (shader del músculo: `uPartOn`, `uPartColors`, `uPartSel`), con una línea de luz entre ellas.
  No se abre ningún dibujo aparte. La parte elegida se enciende y las demás se apagan.
- **Etiquetas flotantes tocables** (nombre, series y nivel), en columna junto al músculo y unidas a su franja por una línea;
  entran «levantándose» mientras llega el zoom. También se elige tocando la franja sobre el modelo. Sustituyen a la etiqueta
  general del músculo mientras se ven.
- El reparto es **esquemático** (`PART_BANDS` en `lib/body3d/logic.ts`): pecho y glúteos de abajo arriba; hombros y cuello de
  atrás adelante, y para estos la cámara se va al costado, porque de frente no se distinguen. No hay mallas por parte.
- El dibujo plano ampliado (`MuscleZoom`) queda solo para la figura 2D (sin WebGL o por preferencia).

## Debajo del cuerpo, una sola tarjeta (2026-11-28)

Al tocar un músculo había tres capas con lo mismo: la etiqueta con su desplegable, los botones de partes con sus series
y un panel plegable por parte, además de las etiquetas del cuerpo 3D. El usuario lo vio como un batiburrillo. Ahora hay
una sola tarjeta que se lee de arriba abajo: qué músculo (y parte) es y cuánto lleva, sus partes en una fila, «Fortalecer /
Estirar» y la lista. Elegir una parte, en el cuerpo o en la fila, solo cambia el título, una frase y la lista. Se quitan
`MuscleTip` y el panel plegable; las series por parte se leen en las etiquetas del cuerpo y la ficha completa sigue
detrás de «Más detalle». Cada fila dice una cosa: con parte, cuánto le dedica; sin ella, dónde se hace.

## Cómo estirar cada músculo (2026-11-28)

Solo había 8 estiramientos (pecho, hombros, glúteos y cuello) y ninguno decía cómo se hace. Ahora hay 25, al menos uno
por cada uno de los 14 músculos y varios para los que más se piden (lumbares, glúteos, isquios, cuádriceps, pecho). Cada
uno lleva `howTo`: dos o tres pasos cortos (postura, qué mover, dónde se nota o qué evitar), escritos a mano en el
catálogo base y guardados en la base de datos (columna nueva `ExerciseCatalog.howTo`), no en la web: así llegan igual a
cualquier pantalla y al chat. No hay animación: una figura de palo estirando no era creíble; el texto sí.
Se integran en tres sitios: la pestaña «Estirar» de la tarjeta del músculo (primer paso en la fila), la ficha del
ejercicio (pasos numerados) y «Estira lo de hoy», que tras una sesión propone un estiramiento por músculo principal
trabajado y lo apunta de un toque (2 × 30 s). Siguen sin contar como series ni carga. No hay «aductores» en la lista
cerrada de músculos, así que no hay estiramiento propio de la cara interna del muslo; añadirlo es añadir un músculo.

## Glúteo en tres partes, partes que siguen las fibras, y calentar y estirar cada zona (2026-11-28)

- **Glúteo: mayor, medio y menor.** Antes medio y menor iban juntos («Lateral»). El usuario los quiere separados y con sus
  nombres. El menor trabaja al separar la pierna y girarla hacia dentro: tiene dos ejercicios en los que va primero.
  Reparto por defecto 70 / 20 / 10. Las sesiones antiguas no se recalculan: el menor empieza a contar desde ahora.
- **Las partes siguen el recorrido de las fibras.** En el modelo 3D eran franjas rectas. Ahora son abanicos: cada punto
  del músculo se mide en su caja y su parte sale de t = 0,5 + g · num / den (`partT`), que con den variable hace que las
  líneas se junten donde se juntan las fibras (la axila en el pecho, media altura del brazo en el hombro, el lateral de
  la cadera en el glúteo). Sigue siendo una regla sobre una malla por músculo, no una malla por parte: en el glúteo la
  malla es casi toda glúteo mayor y el medio y el menor quedan pequeños arriba, que es donde asoman de verdad.
- **Cada parte tiene con qué trabajarse y con qué estirarse** (lo exige un test). Para el pecho, el mismo estiramiento
  en la puerta con el codo bajo, a la altura del hombro o alto, que es lo que cambia qué fibras tiran.
- **Calentamientos.** Uno o más por músculo, con sus pasos. Se guardan como `stretch` + `warmup`: «no suma carga» ya
  estaba resuelto en una docena de sitios para los estiramientos y un calentamiento se comporta igual; `warmup` solo
  los distingue al enseñarlos. Se apuntan con 1 × 30 s. En el buscador salen dentro del filtro «Estirar».

## Ejercicios por parte, completos (2026-11-29)

Pecho, deltoides y glúteo: cada una de sus nueve partes tiene al menos tres ejercicios en los que es la que más trabaja,
alguno sin material y alguno con (lo exige un test; faltaba, por ejemplo, algo en casa para el lado del hombro). Cada
uno explica cómo se hace: los que tienen animación, con ella; el resto, con tres pasos escritos a mano en
`database/prisma/exerciseHowTo.ts` (aparte del catálogo para no alargar cada línea). No se han añadido animaciones: la
figura de perfil no distingue un press inclinado de uno plano ni unas elevaciones laterales, y una animación que no
enseña la diferencia confunde más que el texto. La ficha dice dónde trabaja con una frase y abre el dibujo del músculo
con la parte marcada.

## Partes de abdominales y trapecio (2026-11-29)

Abdominales: superior, inferior y oblicuos. Trapecio: superior, medio e inferior. Criterio para dar partes a un músculo:
que haya haces con dirección de fibra distinta y ejercicios que los carguen de forma distinta. El trapecio lo cumple
de sobra (Johnson y cols., Clin Biomech 1994, describen sus fascículos; Ekstrom y cols., JOSPT 2003, miden que encoger
carga arriba, la T en medio y la Y abajo). El recto del abdomen, no tanto: los estudios de EMG (Sarti 1996, Lehman y
McGill 2001, Clark 2003) ven que se contrae casi entero y la diferencia arriba/abajo es pequeña. Se separa porque es
útil para elegir ejercicio (enrollar el tronco o subir la pelvis), y el texto de cada parte dice que no se aísla.
Bíceps, tríceps, cuádriceps, isquios y dorsal se quedan sin partes: sus cabezas existen, pero la malla 3D no las
distingue y habría que rehacerla.

## Ningún músculo sin ejercicios propios (2026-11-29)

Pedido por el usuario. Antebrazos no tenía ningún ejercicio que los trabajara como principal (solo salían de apoyo),
bíceps tenía dos y el cuello, uno por parte en lados y nuca. Se añaden 46 ejercicios de fuerza para antebrazos, bíceps,
tríceps, dorsales, lumbares, isquios, cuádriceps, gemelos y cuello. Regla nueva, con test: cada uno de los 14 músculos
y cada una de las 18 partes tiene al menos tres ejercicios de fuerza propios, alguno sin material y alguno con; y TODO
ejercicio de fuerza del catálogo explica cómo se hace (animación o tres pasos en `exerciseHowTo.ts`), no solo los de
músculos con partes. El cardio (correr, pádel, yoga…) se queda sin pasos: son actividades, no un gesto que explicar.
Los de cuello son siempre suaves (el peso de la cabeza o una banda floja) y lo dicen en sus pasos. Sin animaciones
nuevas, por lo mismo que en «Ejercicios por parte, completos».

El contraste de las FORMAS de las partes con atlas de anatomía está en `docs/contraste-partes-musculo.html`: pecho,
trapecio y glúteos salen mal repartidos. Es un informe para decidir; no se ha cambiado ningún dibujo.

## El core, como parte profunda de los abdominales (2026-11-29)

El «core» no es un músculo sino un conjunto (transverso, oblicuos, lumbares, suelo pélvico). En vez de un músculo
nuevo, que pediría malla 3D, figura plana y recalcular cargas, es la cuarta parte de abdominales
(`abdominales.profundo`, rotulada «Core»): lo que trabaja al sujetar el tronco quieto (planchas, bicho muerto, Pallof,
rueda). Tiene botón, ejercicios, estiramiento y dibujo, pero no franja sobre el cuerpo 3D (`DEEP_PARTS`): el transverso
está debajo de todo y pintarlo en la superficie sería inventar. Los lumbares siguen siendo músculo aparte y salen de
apoyo en estos ejercicios.

## Aductores, decimoquinto músculo (2026-11-29)

La cara interna del muslo ya tenía relieve en el 3D pero no era un músculo: ahora lo es (`aductores`), con siete
ejercicios, dos estiramientos y un calentamiento. Va en `OPTIONAL_MUSCLES`, como el cuello: no compite por «el menos
trabajado» ni sale en la semana si no se ha hecho, para no reñir a quien no lo entrena aparte. Las sentadillas y
zancadas ya guardadas no le suman carga (no se recalcula el pasado). El enum de músculos de las herramientas del
agente crece con él; no se ha pasado la evaluación porque no cambia ningún prompt.

## Ningún ejercicio a medias (2026-11-29)

El cardio y los deportes también explican cómo se hacen (tres pasos: postura, ritmo y qué vigilar), y cada ejercicio
dice qué parte trabaja también en sus músculos de apoyo (`exerciseSupportParts.ts`): el abdomen de una sentadilla es
el core, el trapecio de un press es el superior, el de un remo el medio. Antes, sin parte declarada, el apoyo se
repartía con el reparto por defecto del músculo, que no decía nada. Consecuencia buscada: las series por parte ya
cuentan ese trabajo (unas flexiones suman medio punto al core). Va en un fichero aparte, por nombre, para no alargar
cada línea del catálogo; lo que trabaja el músculo entero (colgarse, el hombro al nadar) se deja sin parte.

## El core se pinta en el cuerpo 3D como una faja rayada

El core (transverso del abdomen) se podía elegir pero no se veía en el modelo: está debajo de recto y oblicuos y no
tiene superficie propia. Se pinta como una faja de rayas en espiga a la altura de la cintura, encima de las otras
partes, con el color de su carga; al elegirlo, las demás se apagan y la faja se enciende. Rayas y no relleno, para
que se siga viendo lo que hay encima y se entienda que es una capa de debajo. La altura es aproximada (de las
costillas a la cadera) y solo cubre delante y los costados: la parte de la espalda no se dibuja. Tocando el cuerpo
se siguen eligiendo las partes de la superficie; el core, con su botón o su etiqueta.

## Cuádriceps en tres partes y tibial como músculo

El cuádriceps se parte en lateral (vasto externo), central (recto femoral) e interna (vasto interno, la «lágrima»).
Lo que la investigación sí separa es el recto femoral de los vastos: cruza la cadera y apenas crece con sentadillas,
y sí con la extensión de rodilla (Zabaleta-Korta y cols., 2021; Kubo y cols., 2019). Por eso los ejercicios «del
centro» son extensiones, sentadilla sissy y subir la pierna recta. Entre el vasto de fuera y el de dentro la
diferencia es pequeña y discutida: los de «la interna» (talones elevados, bajada de escalón, extensión final con
banda) le piden algo más, no la aíslan, y la ficha lo dice. El vasto intermedio, debajo del recto, no se dibuja.
Todas las sentadillas, zancadas y el pedaleo cuentan para lateral e interna.

El tibial anterior (la espinilla) pasa de relieve a músculo, el decimosexto: tenía ya su forma en el modelo y
faltaba la parte de delante de la pierna. No se señala como carencia (`OPTIONAL_MUSCLES`), como cuello y aductores.
El «lateral del muslo» que separa la pierna no es un músculo nuevo: es el glúteo medio y menor, que ya tienen sus
ejercicios (abducciones, almeja, pasos laterales).

El visor del cuerpo lleva un 15 % más de alto, a petición del usuario.

## Todo ejercicio con su muñeco, y el movimiento en pequeño en las listas (2026-11-29)

- **Qué pidió el usuario:** ver el movimiento ya en la lista (no solo el músculo), aunque sean dos fotogramas, y que al
  abrir cualquier ejercicio esté el muñeco haciéndolo.
- **Todo el catálogo tiene animación** (antes 21 de 225): 156 movimientos nuevos, 175 en total. Varios ejercicios
  comparten movimiento cuando el gesto es el mismo (los curl de muñeca, las elevaciones laterales con mancuernas,
  botellas, polea o banda…). Hay test: ningún ejercicio del catálogo se queda sin la suya.
- **Remo, puente y abdominal vuelven.** Se retiraron por no quedar creíbles; el usuario prefiere verlos todos. Siguen
  siendo un muñeco de palo: se busca que se entienda el gesto, no que sea un vídeo.
- **Lo que de perfil no se ve, se dibuja de frente** (elevaciones laterales, abrir la pierna, zancada lateral, giros,
  tumbado de lado). Mismo esqueleto: `near` es el lado derecho del dibujo y `far` el izquierdo. Limitación asumida: los
  hombros y la cadera son un solo punto, así que de frente el muñeco es estrecho.
- **Los movimientos nuevos no llevan indicaciones propias** (`cues` vacío): debajo de la animación van los pasos del
  ejercicio (`howTo`), que ya existían. Así no hay dos textos distintos para lo mismo.
- **Aproximaciones conocidas:** el muñeco no tiene muñeca ni escápula (los curl de muñeca mueven el antebrazo; los
  encogimientos doblan un poco el codo); aperturas y pájaros se ven como un press o un remo corto; yoga, pilates, pádel
  y fútbol enseñan UN gesto de ejemplo; las gomas y los cables no se dibujan (sí el poste).
- **Miniatura en las listas** (`MoveThumb`): las dos posiciones que resumen el gesto (`Move.still`), alternándose con
  un fundido. Va dibujada con trazos sueltos, sin articulaciones ni fotogramas clave, y las filas fuera de pantalla no
  se pintan (`.row-lazy`): la lista completa son 225 filas. Es además el botón de «cómo se hace». Con «reducir
  movimiento» no alterna: se ve la primera posición y, tenue, la segunda.
- **Orden de la fila del buscador:** músculo en rojo, movimiento en pequeño, nombre.

## «Atrás» deshace lo último y la página no se desplaza (2026-11-29)

- **Qué fallaba.** Cada pestaña apilaba una entrada del historial y los paneles o el músculo tocado no contaban: con
  un panel abierto en Ejercicio, «atrás» saltaba a Chat. Y la página entera podía desplazarse 45 px (los botones
  `sr-only` de los músculos, al ser absolutos, se salían del contenedor con scroll): la cabecera desaparecía y quedaba
  un hueco en blanco sobre la barra, que además tapaba 4 px del contenido.
- **Decisión.** Un solo modelo (`lib/nav.ts`, reglas en `planNavigation`): «atrás» cierra lo último abierto (panel,
  paso del panel, músculo, sección de Ajustes); cambiar de pestaña sustituye en vez de apilar, salvo desde Chat, de modo
  que desde cualquier pestaña «atrás» vuelve a Chat y el siguiente sale. «‹ Ajustes» y el botón Chat retroceden en
  vez de apilar. Cada entrada lleva su rastro en `history.state.nai`.
- **Por qué así.** Es lo que hace una app de Android con barra inferior, y es donde se usa (TWA). Las capas son entradas
  con la misma URL: recargar o compartir el enlace no reabre paneles.
- **Scroll.** Carcasa fija con `overflow-clip`, contenedores de scroll con `relative`, barra inferior dentro del flujo y
  `interactive-widget=resizes-content` para que el teclado encoja la app en vez de empujarla.

## Asistente de rutinas: entrevista de toques, reglas fijas y vigencia (2026-11-29)

- **Qué es.** Una «varita» en Ejercicio y en Ajustes → Mi rutina: seis preguntas de un toque (objetivo, días, sitio,
  tiempo, nivel y músculos a reforzar) con forma de conversación. Desde la primera respuesta se ve arriba la semana
  propuesta (un cuerpo por día) y se rehace con cada respuesta; al final, el detalle y unas sugerencias.
- **Sin modelo.** La propuesta la calcula `services/routinePlanner.ts` con reglas fijas (`planRoutine`, puro): es
  inmediata, no gasta API, da siempre lo mismo para las mismas respuestas y se puede testear. Encaja con la regla de que
  los números y el catálogo son del código. Quien quiera pedirla con sus palabras sigue teniendo el chat (`set_routine`).
- **Reparto.** 1-3 días: cuerpo entero (tres variantes que empiezan por músculos distintos); 4: torso y pierna; 5-6:
  empuje, tirón y pierna. El tiempo decide cuántos ejercicios; el objetivo, las repeticiones y si hay cardio al final; el
  nivel, las series. Cada hueco se llena con el mejor ejercicio del catálogo para ese músculo (`rankForPlan`: lo que la
  persona ya hace, el material del sitio, que sea su músculo principal, que sea un básico), variando de un día a otro
  solo entre los cuatro mejores. A quien empieza no se le ofrecen los exigentes (`HARD`).
- **Proponer no guarda.** `POST /api/exercise/routine/plan` devuelve la semana y nada más. El borrador se entrega al
  editor de rutina de siempre, que es donde se retoca («↻» cambia un ejercicio por otra de sus alternativas, que vienen
  en la propuesta) y se crea con el mismo `PUT`. Un solo sitio para editar rutinas, venga de donde venga.
- **Vigencia.** `Routine.endsOn` (domingo, o null = sin fin). Se elige en semanas contando la actual (`weeks` en el
  `PUT`; en domingo cuenta desde el lunes). Pasado ese día la rutina sigue guardada pero `expired`: no propone «lo que
  toca hoy» ni se puede confirmar, y la tarjeta ofrece renovarla o preparar otra. Sigue habiendo UNA rutina por usuario:
  crear una nueva sustituye a la anterior. Editar sin decir `weeks` conserva la vigencia (así el chat no la borra).
- **Pendiente si se pide.** Empezar «la semana que viene» conservando la rutina actual hasta entonces (hoy sería tener
  dos rutinas), y progresión entre semanas (subir series o carga).

## Monigotes en 3D: dar volumen a las posturas planas, sin posturas nuevas (2026-11-29)

- **Por qué.** Algunos movimientos no se entienden de perfil y no había forma de saber si el fallo era del dibujo o de
  la perspectiva. Poder girarlos lo resuelve.
- **Cómo.** No se redibuja nada: las 175 posturas planas se convierten en un esqueleto 3D (`lib/move3d/lift.ts`) y se
  pintan con three, que ya estaba en la app por el cuerpo 3D (`scene.ts`, cargado en diferido). Pesa unos KB de código:
  ni modelos ni animaciones grabadas, que serían decenas de MB.
- **Tres casos.** De perfil (la mayoría): los dos lados del cuerpo se separan en profundidad, y sale un 3D creíble. De
  frente (15) y tumbado de lado (7): el dibujo no trae fondo, así que girados quedan como una lámina; la ficha lo dice
  en vez de aparentar. Darles fondo de verdad exige redefinir esas posturas una a una: pendiente, movimiento a movimiento.
- **Plano por defecto.** El 3D es una opción que se recuerda por dispositivo. Las miniaturas de las listas siguen
  planas (doscientas escenas 3D gastarían batería para nada).
- **Comprobado con capturas y juez.** Recorrido real a tamaño móvil y hojas de contacto de 20 movimientos desde seis
  ángulos, valoradas por un juez independiente: «apto con reservas». Sin arreglar: el giro de tronco no se aprecia.

## Maniquí: el cuerpo detallado se mueve por piezas rígidas, como tercera vista (2026-11-29)

- **Por qué.** Había dos cuerpos 3D: uno detallado y quieto (músculos y sus partes) y un monigote de cilindros que hace
  los ejercicios. La pregunta era si el detallado podía hacerlo todo.
- **Cómo.** Sin deformar mallas ni grabar animaciones: la anatomía se corta en 13 piezas rígidas (pelvis, pecho, cabeza
  y, por lado, brazo, antebrazo, muslo, pierna y pie) con una esfera en cada articulación que tapa el corte, como un
  maniquí de dibujo. Cada pieza recibe una matriz por fotograma sacada de la misma postura plana que ya usan el dibujo
  y el monigote (`lib/maniqui/`). Las 153 posturas de perfil valen tal cual: no se redibuja ninguna.
- **Piernas clavadas, brazos anatómicos.** Rodilla y tobillo van donde dice el dibujo (los pies no resbalan), estirando
  el hueso lo justo. Brazos y tronco conservan su largo real, salvo cuando las manos están apoyadas o agarradas
  (flexiones, dominadas, plancha): entonces también se clavan al dibujo. Eso se deduce de la propia postura
  (`handsPlanted`), porque casi ningún movimiento lo declaraba.
- **Descartado.** Piel continua con huesos (skinning): mejor acabado en codos y hombros, pero obliga a pesar a mano
  cada vértice de una malla que se genera por código y cambia a menudo.
- **Es una opción, no un sustituto.** «Plano · 3D · Maniquí», recordado por dispositivo. Lo dibujado de frente o tumbado
  de lado (22 movimientos) no tiene dato de fondo: ahí no se ofrece y sale el 3D de siempre.
- **Comprobado con capturas y juez.** Primero como prototipo fuera del repositorio y luego dentro de la app, doce
  ejercicios a tamaño móvil. El juez dio «apto con reservas» y señaló que el selector y la pista de uso tapaban la
  figura: se reencuadró dejando libre la franja de los controles y la pista se retira sola a los 3,5 s. Sin arreglar:
  manos abiertas que no agarran, glúteo y deltoides que se despegan en los extremos, figura algo pequeña en el visor.
