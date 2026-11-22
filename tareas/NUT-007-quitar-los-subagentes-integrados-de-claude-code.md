---
id: NUT-007
titulo: "Quitar los subagentes integrados de Claude Code"
estado: backlog
area: limpieza
impacto: bajo
esfuerzo: XS
rice:
  reach: 10
  impact: 0.25
  confidence: 0.5
  effort: 0.1
creada: 2026-11-23
cerrada: 
origen: "Captura de peticiones (23-11-2026)"
---
## Qué

Averiguar cómo ocultar Explore, Plan, general-purpose, claude y statusline-setup de la lista de subagentes del orquestador (reglas de permisos o una opción del SDK) y aplicarlo.

## Por qué

El orquestador los ve en su herramienta Agent (~600 tokens) y podría delegar en ellos por error.

## Resultado esperado

Solo ve sus tres subagentes. Antes de hacerlo, comprobar que existe una forma documentada.

## Resultado


