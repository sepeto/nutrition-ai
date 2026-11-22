---
id: NUT-001
titulo: "Fotos de referencia pesadas en báscula"
estado: siguiente
area: calidad
impacto: alto
esfuerzo: S
rice:
  reach: 10
  impact: 2
  confidence: 0.8
  effort: 0.5
creada: 2026-11-23
cerrada: 
origen: "Balance del contexto (23-11-2026)"
---
## Qué

Pesar en báscula 15-20 platos reales (desayunos, salteados, platos con aceite, fruta, algo envasado), fotografiarlos como se haría en la app y guardarlos en `harness/evals` con los gramos reales de cada ingrediente. `npm run eval` los pasa por Food Vision y compara.

## Por qué

Hoy no hay forma objetiva de saber si un cambio de modelo, de prompt o de regla mejora o empeora la estimación. Las notas de los jueces miden plausibilidad, no gramos reales. Sin esto, todo lo demás es opinión.

## Resultado esperado

Un número de error (p. ej. % de error en kcal por plato) que se pueda comparar antes y después de cada cambio. Primera medida: Haiku frente a Sonnet frente a Opus en Food Vision.

## Resultado


