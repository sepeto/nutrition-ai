---
id: NUT-004
titulo: "Búsqueda en lote en el catálogo"
estado: backlog
area: velocidad
impacto: medio
esfuerzo: S
rice:
  reach: 8
  impact: 0.5
  confidence: 0.8
  effort: 0.15
creada: 2026-11-23
cerrada: 
origen: "Balance del contexto (23-11-2026)"
---
## Qué

Que `search_food` acepte una lista de alimentos y devuelva los candidatos de todos a la vez.

## Por qué

Food Vision hace 2-3 rondas de búsquedas (7 + 3 en la foto de las gulas) y cada ronda es una llamada más al modelo con todo el contexto.

## Resultado esperado

Una ronda en vez de dos o tres: unos segundos menos por foto y menos tokens leídos.

## Resultado


