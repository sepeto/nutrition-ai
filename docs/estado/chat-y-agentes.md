# Estado · Chat y agentes

Actualizado: 2026-11-29 (cifras de uso: auditoría del 29-11).
Vuelve al índice: [ESTADO.md](../ESTADO.md). Cada cifra lleva la fecha en que se midió.

## Funciona

- Cinco agentes: orquestador, food-vision, food-research (el único con acceso a la web), nutrition-coach y learning-memory.
- Con foto, el código lanza food-vision antes que el orquestador.
- Notas de voz transcritas en el propio servidor (Parakeet).
- «Lo de siempre»: un toque registra una comida habitual sin pasar por el modelo.
- Alimentos que no están en el catálogo se buscan en la web con tres fuentes.

## A medias

- La memoria de reglas aprendidas: 0 reglas tras 56 correcciones (29-11). Propone poco.
- Revisión del uso real: sigue abierta como NUT-010 aunque parte de su trabajo ya está en producción.

## Problemas abiertos

- El 48 % de las comidas con foto se corrigen después (29-11). Objetivo: menos del 25 %.
- Lentitud: mediana de 10,1 s y p95 de 36,8 s; con foto, mediana de 23,8 s (29-11). Objetivo con foto: 12 s.
- 8 de 51 fotos no pasaron por Food Vision (29-11).
- Aparecen cifras que no salen de ninguna herramienta (29-11).
- Totales del día que no cuadran en dos turnos (25-11 a las 21 h y 26-11 a las 14 h), sin investigar.
- Eval de fotos: 3 de 8 aciertos y 98 % de error medio en gramos, con umbral del 50 % (28-11).

## Pendiente sin tarea

- Reproducir los totales que no cuadran.
- Que la memoria aprenda con un listón más bajo, por familias de alimentos.
- Coherencia y alcohol en las estimaciones del catálogo.

## Tareas de esta área

- [NUT-010](../../tareas/NUT-010-revision-uso-real-26-11.md) · en curso
- [NUT-001](../../tareas/NUT-001-fotos-de-referencia-pesadas-en-bascula.md) · siguiente
- [NUT-003](../../tareas/NUT-003-regla-de-aceite-y-de-dudas-en-fotos.md) · backlog
- [NUT-004](../../tareas/NUT-004-busqueda-en-lote-en-el-catalogo.md) · backlog
- [NUT-005](../../tareas/NUT-005-atajo-para-fotos-menos-saltos-entre-agentes.md) · backlog
- [NUT-006](../../tareas/NUT-006-agrupar-herramientas-poco-usadas-del-orquestador.md) · backlog
- [NUT-007](../../tareas/NUT-007-quitar-los-subagentes-integrados-de-claude-code.md) · backlog

## De dónde salen los datos

- `harness/CLAUDE.md` (cómo están hechos los agentes).
- `docs/auditoria-2026-11-29.html` y `docs/auditoria-2026-11-28.html` (uso real).
