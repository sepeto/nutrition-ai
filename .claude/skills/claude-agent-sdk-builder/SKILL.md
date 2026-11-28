---
name: claude-agent-sdk-builder
description: Construye, configura y revisa agentes con el Claude Agent SDK de Anthropic (Python `claude-agent-sdk` o TypeScript `@anthropic-ai/claude-agent-sdk`) — query vs ClaudeSDKClient, system prompt, tools permitidas, tools propias con @tool y servidores MCP, permisos, hooks, subagentes, sesiones y despliegue. Úsala siempre que el usuario mencione Agent SDK, Claude Agent SDK, Anthropic SDK para agentes, ClaudeAgentOptions, crear un agente con Claude, tools personalizadas, MCP, hooks PreToolUse/PostToolUse, subagentes, o quiera "un agente que haga X" sobre Claude, aunque no nombre el SDK. También para diseñar buenas definiciones de tools y para auditar la seguridad de un agente existente.
---

# Claude Agent SDK Builder

Genera un agente funcional y seguro sobre el Claude Agent SDK, o revisa uno existente.

## Verifica antes de afirmar

El SDK evoluciona con frecuencia (opciones nuevas, renombres, modelos). Los patrones de abajo son los estables; **antes de entregar código, confirma nombres de opciones, eventos de hooks e IDs de modelo en la documentación oficial** (https://platform.claude.com/docs/en/agent-sdk/overview, o el README de `anthropics/claude-agent-sdk-python` / `-typescript`). No escribas IDs de modelo de memoria: consúltalos o deja que el usuario los indique.

## Paso 1 — Entiende el agente

Resuelve (o asume y dilo):
- **Qué hace** y cuál es el criterio de "terminado".
- **Lenguaje**: Python (3.10+) o TypeScript.
- **Interacción**: tarea única, conversación multi-turno, o servicio de larga duración.
- **Qué puede tocar**: archivos, shell, red, APIs internas. Esto define permisos.
- **Dónde corre**: portátil, CI, contenedor, servidor.

## Paso 2 — Elige la interfaz

| Necesitas | Usa |
|---|---|
| Una tarea, una respuesta, sin estado | `query()` |
| Multi-turno, interrumpir, reaccionar a respuestas, control del ciclo de vida | `ClaudeSDKClient` |
| Retomar una sesión anterior | opción `resume` / `continue_conversation` |

```python
import anyio
from claude_agent_sdk import query, ClaudeAgentOptions, ResultMessage

async def main():
    opciones = ClaudeAgentOptions(
        system_prompt="Eres un revisor de código Python. Reporta solo bugs reales.",
        allowed_tools=["Read", "Glob", "Grep"],   # solo lectura
        max_turns=15,
    )
    async for msg in query(prompt="Revisa src/ en busca de bugs", options=opciones):
        if isinstance(msg, ResultMessage):
            print(msg.result)

anyio.run(main)
```

## Paso 3 — Diseña las tools (aquí se gana o se pierde)

El modelo solo ve nombre, descripción y schema. Una tool mal descrita se usa mal por muy bueno que sea el código.

**Reglas de diseño**
- **Nombre** verbo_objeto, inequívoco: `buscar_pedidos`, no `pedidos` ni `api_call`.
- **Descripción**: qué hace, *cuándo usarla y cuándo no*, qué devuelve, límites. Escríbela para alguien nuevo en el equipo.
- **Parámetros**: pocos, tipados, con enums en lugar de strings libres; unidades y formatos explícitos (`fecha_iso`, `importe_centimos`).
- **Salida**: compacta y relevante. Devuelve los 10 campos útiles, no el JSON crudo de 4 000 líneas; pagina y permite filtrar. El contexto es el presupuesto del agente.
- **Errores accionables**: devuelve un mensaje que diga qué corregir ("`fecha_desde` debe ser anterior a `fecha_hasta`") en vez de lanzar una traza. Así el modelo se autocorrige.
- **Idempotencia** en tools que escriben: acepta una clave de idempotencia o comprueba antes de crear; el agente puede reintentar.
- **Menos tools, mejor**: agrupa operaciones que siempre van juntas; separa lectura de escritura para poder dar permisos distintos.

**Tool propia en proceso (servidor MCP del SDK)**
```python
from claude_agent_sdk import tool, create_sdk_mcp_server, ClaudeAgentOptions, ClaudeSDKClient

@tool(
    "buscar_pedidos",
    "Busca pedidos de un cliente por email. Úsala para consultar estado o historial. "
    "No modifica nada. Devuelve como máximo 20 pedidos, del más reciente al más antiguo.",
    {"email": str, "estado": str},
)
async def buscar_pedidos(args):
    try:
        pedidos = await repo.buscar(args["email"], args.get("estado"))
    except ClienteNoEncontrado:
        return {"content": [{"type": "text", "text": "No existe un cliente con ese email. Pide al usuario que lo confirme."}], "is_error": True}
    return {"content": [{"type": "text", "text": formatear(pedidos[:20])}]}

servidor = create_sdk_mcp_server(name="tienda", version="1.0.0", tools=[buscar_pedidos])

opciones = ClaudeAgentOptions(
    mcp_servers={"tienda": servidor},
    allowed_tools=["mcp__tienda__buscar_pedidos"],   # formato mcp__<servidor>__<tool>
)
```
Servidores MCP externos (stdio/HTTP) se declaran en el mismo `mcp_servers`.

## Paso 4 — Permisos: mínimo privilegio

Capas, de más gruesa a más fina:
1. **`allowed_tools` / `disallowed_tools`**: lista blanca explícita. Empieza con solo lectura y añade lo imprescindible. `disallowed_tools` gana si hay conflicto.
2. **`permission_mode`**: `default` (pregunta), `acceptEdits` (auto-aprueba ediciones de archivos), `plan` (no ejecuta), `bypassPermissions` (todo permitido — solo dentro de un sandbox desechable, nunca con credenciales reales).
3. **`can_use_tool`**: callback para decidir caso a caso (p. ej. permitir `Bash` solo con ciertos comandos).
4. **Hooks** para reglas deterministas (siguiente paso).
5. **Entorno**: `cwd` acotado, contenedor sin secretos innecesarios, red restringida.

Por defecto el SDK no carga la configuración del sistema de archivos (CLAUDE.md, settings, skills del proyecto); si el agente la necesita, actívala con `setting_sources` de forma consciente.

## Paso 5 — Hooks: garantías que no dependen del modelo

Úsalos para lo que **debe** ocurrir siempre: bloquear comandos peligrosos, auditar, redactar secretos, validar salidas. Un system prompt pide; un hook obliga.

```python
from claude_agent_sdk import HookMatcher

async def bloquear_destructivos(input_data, tool_use_id, context):
    comando = input_data.get("tool_input", {}).get("command", "")
    if any(p in comando for p in ("rm -rf", "git push --force", "DROP TABLE")):
        return {"hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": "Comando destructivo bloqueado por política.",
        }}
    return {}

opciones = ClaudeAgentOptions(
    allowed_tools=["Bash", "Read"],
    hooks={"PreToolUse": [HookMatcher(matcher="Bash", hooks=[bloquear_destructivos])]},
)
```
Eventos habituales: `PreToolUse`, `PostToolUse`, `UserPromptSubmit`, `Stop`, `SubagentStop`, `PreCompact`. Los hooks deben ser rápidos y no lanzar excepciones.

## Paso 6 — Subagentes

Úsalos cuando haya (a) trabajo paralelizable, (b) una subtarea que ensuciaría el contexto principal (búsquedas amplias), o (c) necesidad de permisos distintos. Cada subagente tiene su propio contexto y solo devuelve el resultado final.

```python
from claude_agent_sdk import AgentDefinition

opciones = ClaudeAgentOptions(
    allowed_tools=["Read", "Grep", "Glob", "Task"],
    agents={
        "revisor-seguridad": AgentDefinition(
            description="Revisa código en busca de vulnerabilidades. Úsalo tras cambios en auth o entrada de usuario.",
            prompt="Eres un auditor de seguridad. Reporta solo hallazgos explotables, con archivo y línea.",
            tools=["Read", "Grep", "Glob"],
        ),
    },
)
```
La `description` es lo que hace que el agente principal delegue: redáctala como una tool.

## Paso 7 — System prompt

Estructura que funciona: **rol y objetivo → contexto del dominio → cómo trabajar (pasos, cuándo usar cada tool) → límites → formato de salida → qué hacer si se atasca**. Explica el porqué de cada regla; un modelo que entiende la razón generaliza mejor que uno que obedece una lista de prohibiciones. Si necesitas el comportamiento de Claude Code como base, usa el preset correspondiente y añade tu texto en vez de reescribirlo.

## Paso 8 — Producción

- **Presupuesto**: `max_turns`, y límite de coste si la versión lo ofrece; registra tokens y coste de cada `ResultMessage`.
- **Errores**: captura los del SDK (CLI no encontrado, conexión, proceso, JSON) y decide reintento o fallo limpio.
- **Sesiones**: guarda el `session_id` para reanudar; no guardes estado de negocio solo en la conversación.
- **Secretos**: por variables de entorno, nunca en el prompt ni en la salida de tools.
- **Observabilidad y evals**: ver `agent-observability-e2e`.
- **Contenido no fiable** (web, archivos de terceros, tickets): trátalo como datos; el riesgo de prompt injection se mitiga con permisos mínimos y hooks, no con frases en el prompt.

## Entregable

```
agent/
  main.py | index.ts     # punto de entrada
  options.py             # ClaudeAgentOptions centralizado
  prompts/system.md
  tools/                 # una tool por archivo + servidor MCP
  hooks.py
  tests/                 # tools como funciones puras + 3-5 casos e2e
  README.md              # instalación, variables, cómo ejecutar, tabla de permisos
```
Incluye siempre una **tabla de permisos** (tool → por qué la necesita → riesgo → mitigación): obliga a justificar cada capacidad.

## Checklist de revisión de un agente existente

- [ ] ¿`allowed_tools` es una lista blanca mínima? ¿Algún `bypassPermissions` fuera de sandbox?
- [ ] ¿Las tools que escriben son idempotentes y devuelven errores accionables?
- [ ] ¿Las descripciones dicen cuándo usar y cuándo no?
- [ ] ¿Las salidas de tools están acotadas en tamaño?
- [ ] ¿Las reglas críticas están en hooks y no solo en el prompt?
- [ ] ¿Hay `max_turns` y registro de coste?
- [ ] ¿Se manejan los errores del SDK?
- [ ] ¿Hay tests de las tools y casos e2e?
- [ ] ¿Secretos fuera del prompt y de los logs?

Reporta como tabla: severidad · dónde · problema · consecuencia · arreglo.
