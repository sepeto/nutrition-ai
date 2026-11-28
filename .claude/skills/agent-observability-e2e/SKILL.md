---
name: agent-observability-e2e
description: Instrumenta observabilidad de extremo a extremo en agentes y aplicaciones LLM — trazas con OpenTelemetry, Langfuse, LangSmith o Phoenix; spans por nodo, llamada al modelo y tool; tokens, coste y latencia; correlación con un trace_id único desde el frontend hasta la base de datos; evals offline y online, tests de regresión en CI, alertas y análisis de causa raíz a partir de trazas. Úsala siempre que el usuario hable de observabilidad, trazas, tracing, telemetría, monitorizar un agente, "por qué falló/tardó/costó tanto", evals, LLM-as-judge, datasets de evaluación, dashboards de agentes, postmortem o RCA de un agente, aunque no pida "observabilidad" con esa palabra.
---

# Observabilidad E2E para agentes

Objetivo: que cualquier ejecución de un agente pueda responderse con datos — **qué hizo, por qué, cuánto tardó, cuánto costó y si el resultado fue bueno**.

Tres capacidades, úsalas juntas o por separado:
1. **Instrumentar** (trazas, métricas, logs).
2. **Evaluar** (calidad, offline y online).
3. **Diagnosticar** (RCA a partir de trazas).

Las APIs de los proveedores cambian a menudo. Usa los patrones de aquí como diseño y **verifica imports y nombres de atributos en la documentación del proveedor elegido antes de entregar código**.

## 0. Elegir stack

| Situación | Recomendación |
|---|---|
| Ya usa LangChain/LangGraph | LangSmith (variables de entorno y listo) o Langfuse vía callback. |
| Quiere open source / self-hosted | Langfuse o Arize Phoenix. |
| Ya tiene Datadog / Grafana / Honeycomb / New Relic | OpenTelemetry con convenciones GenAI → su backend actual. |
| Varios frameworks o vendor-neutral | OpenTelemetry + OpenInference/OpenLLMetry como instrumentación. |
| Claude Agent SDK | Hooks (`PreToolUse`/`PostToolUse`/`Stop`) para emitir spans + exportación OTel si la versión la ofrece. |

Si el usuario no tiene preferencia: **OpenTelemetry como capa de emisión** (no ata a nadie) y un backend LLM-nativo para la vista de trazas.

## 1. Instrumentar

### Modelo de datos: una traza por petición de usuario
```
trace  (petición del usuario)            ← trace_id, user_id, session_id, versión
└─ span agent.run                        ← entrada, salida, resultado final
   ├─ span node/step: planificar
   │  └─ span llm.call                   ← modelo, tokens in/out, coste, latencia, stop_reason
   ├─ span tool: buscar_pedidos          ← argumentos, resultado (resumido), error, duración
   │  └─ span http/db                    ← propagado por contexto
   ├─ span retrieval                     ← consulta, ids y scores de documentos
   └─ span node/step: responder
      └─ span llm.call
```

### Atributos mínimos
Sigue las convenciones semánticas GenAI de OpenTelemetry (`gen_ai.*`) cuando existan; así los dashboards estándar funcionan sin trabajo extra.

| Dónde | Atributos |
|---|---|
| Traza | `user.id` (seudonimizado), `session.id`, `app.version`, `prompt.version`, `environment`, `feature` |
| LLM | proveedor, modelo solicitado y devuelto, tokens de entrada/salida/caché, coste calculado, temperatura, `finish_reason`, tiempo al primer token |
| Tool | nombre, argumentos, tamaño del resultado, éxito/error, tipo de error, reintentos |
| Retrieval | consulta, top-k, ids, scores |
| Agente | nº de pasos, nº de llamadas a tools, motivo de finalización (completado / límite / error / interrumpido) |

### Correlación extremo a extremo
- Genera el `trace_id` en el borde (frontend o API gateway) y propágalo con **W3C Trace Context** (`traceparent`) por HTTP, colas y jobs.
- En grafos con checkpoint: guarda el `trace_id` junto al `thread_id` para unir ejecuciones pausadas y reanudadas.
- Incluye `trace_id` en todos los logs estructurados y devuélvelo al cliente (cabecera o campo): es lo que el usuario pegará en un ticket.
- El feedback del usuario (👍/👎, corrección) se adjunta como *score* a la misma traza.

### Ejemplo neutral con OpenTelemetry (Python)
```python
from opentelemetry import trace

tracer = trace.get_tracer("mi-agente")

async def ejecutar_tool(nombre: str, args: dict):
    with tracer.start_as_current_span(f"tool {nombre}") as span:
        span.set_attribute("gen_ai.operation.name", "execute_tool")
        span.set_attribute("gen_ai.tool.name", nombre)
        span.set_attribute("tool.arguments", redactar(args))
        try:
            resultado = await TOOLS[nombre](**args)
            span.set_attribute("tool.result.size", len(str(resultado)))
            return resultado
        except Exception as e:
            span.record_exception(e)
            span.set_status(trace.Status(trace.StatusCode.ERROR, str(e)))
            raise
```
Antes de escribir spans a mano, comprueba si hay autoinstrumentación para el framework: suele cubrir LLM y tools, y solo queda añadir los atributos de negocio.

### Privacidad y coste de la telemetría
- **Redacta antes de exportar**: PII, secretos, cabeceras de auth. Un procesador de spans central es más fiable que acordarse en cada llamada.
- Decide explícitamente si se guardan prompts y respuestas completos; si no, guarda hash + longitud + muestra.
- Muestreo: 100 % en errores y en trazas con feedback negativo; porcentaje en el resto. Usa *tail sampling* si el backend lo permite.
- Define retención.

### Métricas y alertas
Deriva de las trazas:
- **Fiabilidad**: tasa de éxito de la tarea, tasa de error por tool, % de ejecuciones que tocan el límite de pasos.
- **Latencia**: p50/p95 total, tiempo al primer token, desglose LLM vs tools.
- **Coste**: por petición, por usuario, por feature; tokens de entrada vs salida; ratio de caché.
- **Calidad**: scores de evals online, feedback de usuario.
- **Comportamiento**: pasos por tarea, tools más usadas, bucles (misma tool con los mismos argumentos repetida).

Alertas iniciales razonables: error > X % en 15 min · p95 > umbral · coste por petición > 2× la media semanal · score de calidad cae > N puntos tras un despliegue · pico de ejecuciones en el límite de pasos.

## 2. Evaluar

La observabilidad dice *qué pasó*; las evals dicen *si estuvo bien*.

### Dataset
- 20–50 casos al empezar; mejor pocos y representativos que muchos sintéticos.
- Fuentes: trazas reales (sobre todo fallos y feedback negativo), casos límite del equipo, escenarios BDD existentes.
- Cada caso: entrada, contexto necesario, **criterio de éxito** (respuesta esperada, o rúbrica), etiquetas (categoría, dificultad).
- Cada bug de producción resuelto se convierte en un caso nuevo: así el dataset crece donde duele.

### Tipos de evaluador (del más barato al más caro)
1. **Deterministas**: JSON válido, schema, contiene/no contiene, tool correcta llamada, nº de pasos ≤ N, coste ≤ presupuesto. Úsalos siempre que se pueda.
2. **Por referencia**: coincidencia exacta o semántica con la respuesta esperada.
3. **LLM-as-judge**: para calidad no reducible a reglas (fidelidad al contexto, utilidad, tono).
4. **Humano**: para calibrar al juez y para los casos ambiguos.

### Buen LLM-as-judge
- Un criterio por juez, con rúbrica concreta y escala corta (aprobado/suspenso o 1–3). Las escalas 1–10 dan ruido.
- Pide el razonamiento antes del veredicto y salida estructurada.
- **Calíbralo**: etiqueta a mano ~30 casos y mide el acuerdo con el juez. Sin esto, la métrica no significa nada.
- Evalúa la **trayectoria** además de la respuesta: ¿eligió las tools correctas?, ¿pasos innecesarios?, ¿se recuperó de errores?

### Offline (CI) y online (producción)
- **CI**: ejecuta el dataset en cada cambio de prompt, modelo o tool. Falla el build si la tasa de éxito baja del umbral o si un caso marcado como crítico regresa. Reporta también coste y latencia para ver los trade-offs.
- **Online**: evaluadores sobre una muestra del tráfico real + feedback de usuarios; scores adjuntos a la traza.
- Versiona prompts y datasets; cada resultado debe poder atribuirse a (versión de prompt, modelo, dataset).

Entregable de evals:
```
evals/
  datasets/<nombre>.jsonl
  evaluators/          # deterministas + jueces con su rúbrica
  run_evals.py         # ejecuta, puntúa, escribe informe
  thresholds.yaml      # umbrales que rompen CI
.github/workflows/evals.yml
```

## 3. Diagnosticar (RCA desde trazas)

Cuando el usuario trae una traza, un ID o "el agente falló":

1. **Reconstruye la línea de tiempo**: pasos, decisiones, tools, duraciones.
2. **Localiza el primer punto de desviación**, no el último error. El síntoma suele aparecer varios pasos después de la causa.
3. **Clasifica** la causa:
   - *Prompt/instrucciones*: ambigüedad, regla ausente o contradictoria.
   - *Tool*: descripción confusa, error mal comunicado, salida demasiado grande o vacía.
   - *Contexto*: información necesaria ausente, truncada o enterrada; retrieval irrelevante.
   - *Modelo*: razonamiento incorrecto con contexto suficiente (descártalo solo tras lo anterior).
   - *Orquestación*: bucle, límite de pasos, estado corrupto, condición de carrera.
   - *Infraestructura*: timeout, rate limit, dependencia caída.
4. **Comprueba si es sistemático**: busca otras trazas con la misma firma.
5. **Propón el arreglo y la prueba** que lo habría detectado.

Formato del informe:
```
# RCA: <título>
**Impacto** · **Traza(s)** · **Versión**
## Línea de tiempo
## Primer punto de desviación
## Causa raíz (categoría + evidencia de la traza)
## Factores contribuyentes
## Arreglo propuesto
## Caso de eval nuevo que lo cubre
## Alerta o métrica que lo habría detectado antes
```
Distingue siempre lo que la traza **muestra** de lo que **infieres**; si falta un dato para confirmar la causa, di qué instrumentación añadir.

## Checklist de "observabilidad completa"
- [ ] Una traza por petición, con spans de LLM, tools y retrieval.
- [ ] `trace_id` propagado de borde a base de datos y presente en los logs.
- [ ] Tokens, coste y latencia por span.
- [ ] Versión de prompt, modelo y app en cada traza.
- [ ] Redacción de PII y secretos antes de exportar.
- [ ] Feedback de usuario enlazado a la traza.
- [ ] Dataset de evals + ejecución en CI con umbrales.
- [ ] Evals online sobre muestra.
- [ ] Dashboard (fiabilidad, latencia, coste, calidad) y alertas.
- [ ] Proceso para convertir incidentes en casos de eval.
