---
id: NUT-002
titulo: "Food Vision en Sonnet, el resto en Haiku"
estado: hecho
area: calidad
impacto: alto
esfuerzo: XS
rice:
  reach: 8
  impact: 2
  confidence: 0.5
  effort: 0.1
creada: 2026-11-23
cerrada: 2026-11-28
origen: "Juez externo, primera prueba (23-11-2026)"
---
## Qué

Cambiar en la pestaña Modelos el modelo de Food Vision a Sonnet 5.5. Orquestador, coach y aprendizaje siguen en Haiku.

## Por qué

La foto es donde el modelo marca la diferencia: Haiku sacó 4,5 y 6 en las fotos difíciles (gulas, galleta) y Opus 8,5-9,5. El resto de agentes trabaja con herramientas y cálculo en código, donde Haiku basta.

## Resultado esperado

Menos correcciones en fotos de platos mezclados por unos 2-3 céntimos más por foto. Confirmarlo con NUT-001 o con el juez externo tras una semana.

## Resultado

Aplicado el 28-11-2026 en local y en producción: Food Vision pasa de Haiku 5.5 a Sonnet 5.5; coach y memoria siguen en Haiku (el orquestador, Haiku en producción y Sonnet en local, no se ha tocado). Sin medir todavía: falta confirmar con NUT-001 o con el juez externo tras una semana si bajan las correcciones en fotos.
