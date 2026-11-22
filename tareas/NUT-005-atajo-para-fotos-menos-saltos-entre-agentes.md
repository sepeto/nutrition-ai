---
id: NUT-005
titulo: "Atajo para fotos: menos saltos entre agentes"
estado: backlog
area: velocidad
impacto: medio
esfuerzo: M
rice:
  reach: 8
  impact: 1
  confidence: 0.5
  effort: 0.5
creada: 2026-11-23
cerrada: 
origen: "Balance del contexto (23-11-2026)"
---
## Qué

Que un turno con foto no recorra orquestador → Food Vision → orquestador. Opciones: el orquestador mira la foto él mismo con la skill de raciones, o el servidor llama una sola vez al modelo de visión con salida estructurada y el código empareja con el catálogo.

## Por qué

Cada salto vuelve a cargar el contexto fijo del agente y añade llamadas: es lo que lleva una foto a 17-35 segundos.

## Resultado esperado

Fotos registradas bastante más rápido, sin perder calidad (comprobar con NUT-001).

## Resultado


