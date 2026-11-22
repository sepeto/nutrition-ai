---
id: NUT-009
titulo: "Contexto limpio para los agentes"
estado: hecho
area: coste
impacto: medio
esfuerzo: S
rice:
  reach: 10
  impact: 1
  confidence: 1
  effort: 0.5
creada: 2026-11-23
cerrada: 2026-11-23
origen: "Captura de peticiones (23-11-2026)"
---
## Qué

Excluir CLAUDE.md ajenos, dejar solo las skills del workspace, título fijo de sesión y quitar a Food Vision la orden de abrir la carpeta de reglas.

## Por qué

Los agentes cargaban documentación de desarrollo, instrucciones personales y 13 skills ajenas, y hacían una llamada extra para titular cada sesión. Food Vision no conseguía leer las reglas aprendidas.

## Resultado esperado

Contexto más pequeño y sin ruido.

## Resultado

Orquestador 19.537 → ~12.650 tokens por arranque, Food Vision 12.242 → ~7.730 (−35 %). Sin llamada de título. Food Vision ya no intenta abrir la carpeta de reglas.
