---
id: NUT-008
titulo: "Juez externo con Claude Code"
estado: hecho
area: calidad
impacto: medio
esfuerzo: S
rice:
  reach: 6
  impact: 1
  confidence: 1
  effort: 0.25
creada: 2026-11-23
cerrada: 2026-11-23
origen: "Conversación del 22-11-2026"
---
## Qué

Script que exporta casos de producción (rúbrica, encargo, respuesta, fotos y correcciones) y skill `juez-externo` para puntuarlos desde Claude Code con la suscripción; las notas vuelven al panel de eficacia.

## Por qué

Evaluar con un modelo grande sin gastar API y calibrar si el juez barato de tiempo real (Haiku) es fiable.

## Resultado esperado

Notas comparables con las de los jueces de la app.

## Resultado

Funciona y está desplegado. Primera prueba con 6 fotos: el juez Haiku puntúa a medio punto del externo en casos fáciles; Haiku como Food Vision saca 4,5-8 y Opus 8,5-9,5.
