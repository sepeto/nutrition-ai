# shared/ — el contrato entre capas

Tipos y esquemas sin lógica ni dependencias de Node: los importan el backend y también el navegador.

- `dto.ts` — lo que viaja entre API y web (`MealDTO`, `DayDTO`, `UsualMealDTO`, `ChatStreamEvent`, `AgentRunDTO`…).
- `inputs.ts` — esquemas zod de entrada. Los usan a la vez las rutas HTTP y las herramientas de los agentes.
- `models.ts` — agentes, modelos seleccionables con su precio, y la configuración de modelos y jueces.

## Reglas

- Nada de `node:*`, Prisma ni acceso a red: este paquete se compila dentro de la web.
- Cambiar un DTO es cambiar un contrato: revisa quién lo produce (`services/`) y quién lo pinta (`apps/web`).
- Al añadir un modelo de Claude, añádelo a `MODELS` con su precio: de ahí salen el desplegable y el coste por agente.
