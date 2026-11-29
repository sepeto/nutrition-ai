# Estado · Monitor y jueces

Actualizado: 2026-11-29 (cifras: auditoría del 29-11 e informe del 28-11).
Vuelve al índice: [ESTADO.md](../ESTADO.md). Cada cifra lleva la fecha en que se midió.

## Funciona

- Mapa de cada turno paso a paso, enlazado desde el chat («Ver cómo lo procesé»).
- Evaluaciones: nota media por agente, tendencia y fiabilidad del juez. Media 6,7 / 10: orquestador 6,8, Food Vision 6,7, memoria 8,2, coach 5,9 (29-11).
- Gasto por periodo, día, modelo y agente; logs de servidor, móvil y agentes.
- Juez externo con Claude Code, sin gastar API.

## A medias

- Muestreo: jueces al 15 % y meta-juez al 5 % de los turnos (29-11).

## Problemas abiertos

- Los jueces cuestan 2,6 veces lo que los agentes (23 a 29-11).
- El juez pone un 2 a los turnos que el orquestador delega bien en el coach.
- El 5 % de las salidas del juez se rechazan por formato (29-11).
- El meta-juez coincide con el juez en el 77 % de los casos (29-11).
- Langfuse no está en producción; los logs se pierden en cada despliegue.

## Pendiente sin tarea

- Enseñar al juez las herramientas del subagente.
- Hacer opcional el campo `improvement` del juez.
- Que el meta-juez no relea la foto y que los jueces no escriban caché.
- Logs a un volumen con rotación.

## Tareas de esta área

- [NUT-008](../../tareas/NUT-008-juez-externo-con-claude-code.md) · hecho
- [NUT-002](../../tareas/NUT-002-food-vision-en-sonnet-el-resto-en-haiku.md) · hecho

## De dónde salen los datos

- `harness/CLAUDE.md` (jueces y trazas).
- `docs/informe-2026-11-28-tests-y-costes.html`, `docs/auditoria-2026-11-29.html`.
