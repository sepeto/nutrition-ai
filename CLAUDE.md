# Nutrition AI

App personal de seguimiento nutricional: el usuario manda fotos o texto de lo que come (y cuenta el ejercicio que
hace), unos agentes (Claude Agent SDK) lo identifican y registran en PostgreSQL, y un dashboard lo muestra. Cuatro pestañas: Chat · Hoy · Ejercicio · Ajustes.
Monorepo npm workspaces, TypeScript ESM ejecutado con `tsx` (no hay paso de compilación en el backend).

## Mapa

| Carpeta | Qué es | Su guía |
|---|---|---|
| `shared/` | Tipos y esquemas que cruzan capas (DTO, modelos, entradas zod) | `shared/CLAUDE.md` |
| `database/` | Esquema Prisma, migraciones, semilla | `database/CLAUDE.md` |
| `services/` | Lógica determinista: CRUD, cálculos, agregados. **Sin LLM** | `services/CLAUDE.md` |
| `harness/` | Todo lo agéntico: agentes, skills, reglas, herramientas, jueces, trazas | `harness/CLAUDE.md` |
| `apps/api/` | HTTP (Fastify): une web, servicios y harness | `apps/api/CLAUDE.md` |
| `apps/web/` | Interfaz (Next.js), móvil primero | `apps/web/CLAUDE.md` |
| `infrastructure/` | Docker: PostgreSQL y Langfuse | `infrastructure/CLAUDE.md` |
| `docs/` | La foto del proyecto (ver «Documentos vivos») y `arquitectura.html` (diagramas) | — |
| `tareas/` | Mini Jira: una tarea por `.md`, tablero kanban con RICE (`npm run tareas`, skill `tareas`) | `tareas/README.md` |
| `prototipo/` | Maqueta HTML aprobada por el usuario. Referencia visual, no se ejecuta | — |

Dependencias, siempre en este sentido: `web → api → harness → services → database`, y todos pueden usar `shared`.
Nunca al revés (p. ej. `services` no importa de `harness`).

## Documentos vivos: de dónde venimos, dónde estamos, a dónde vamos

| Pregunta | Fichero | Cuándo se toca |
|---|---|---|
| Qué es el producto y para qué | `docs/PRD.md` | Solo si cambia el rumbo |
| De dónde venimos | `docs/DECISIONES.md` | Con cada decisión de diseño nueva |
| Dónde estamos | `docs/ESTADO.md` (índice) → `docs/estado/<área>.md` (detalle) | Al cerrar cada trabajo |
| A dónde vamos, definido | `tareas/INDICE.md` (lo genera `npm run tareas`) → `tareas/NUT-*.md` | Al crear, mover o cerrar una tarea |
| A dónde vamos, sin definir | `docs/OBJETIVOS.md` | Cuando sale una idea o un deseo |

- Para situarse basta leer `docs/ESTADO.md`; el detalle de un área se abre solo si se va a trabajar en ella.
- Al terminar un trabajo: actualizar la línea del área en `ESTADO.md` y su fichero de detalle (cada cifra con su
  fecha), y proponer como tarea lo que quede pendiente (skill `tareas`; nunca crearla sin aprobación).
- Una idea de `OBJETIVOS.md` que se concreta pasa a `tareas/` y se borra de allí.
- Los informes con fecha de `docs/` (`estado-…`, `avance-…`, `auditoria-…`) son fotos de un día: no se actualizan.

## Reglas que no se rompen

1. **La base de datos es la fuente de verdad.** Los agentes no "recuerdan" comidas: las leen con herramientas.
2. **Los números los calcula el código, no el modelo.** Macros, sumas y medias salen de `services/`.
   El modelo solo aporta: qué alimento es, cuántos gramos y, si no está en el catálogo, sus valores por 100 g.
   Con el ejercicio igual: el modelo dice qué ejercicio y cuánto (minutos o series × repeticiones); las kcal, los
   músculos y el balance los calcula `services/exercise.ts`.
3. **La clave de Anthropic vive solo en el backend** (`.env`, nunca en `apps/web`, nunca en git).
4. **No se registran comidas hipotéticas.** Solo lo que el usuario dice o enseña que ha comido. Tampoco ejercicio
   planeado: una rutina es una plantilla; cuenta la sesión hecha.
5. **Las reglas aprendidas las valida el usuario.** El agente propone; solo al aceptar se escribe el `.md`.
   Las reglas base (`rules/core`) no las toca ningún agente.
6. **Nada de infraestructura concreta en el código de negocio.** Imágenes tras `ImageStorage`, configuración
   por variables de entorno: el destino (Google Cloud u Oracle Cloud) aún no está decidido.

## Comandos

```
npm run db:up          # PostgreSQL en Docker (puerto 5544)
npm run db:migrate     # aplicar migraciones
npm run db:seed        # usuario, objetivos y catálogos base (alimentos y ejercicios)
npm run langfuse:up    # Langfuse en Docker (http://localhost:3000)
npm run dev            # API (4200, solo localhost) + web (3200, abierta a la red local)
npm test               # vitest, con el agente simulado (no gasta API)
npm run typecheck
npm run smoke -w @nutrition/harness -- "he comido..." [foto]   # un turno real desde consola
npm run eval           # fotos de referencia contra Food Vision (gasta API)
npm run db:reset-data  # borra comidas, chat y ejecuciones; conserva usuario y catálogo
npm run catalogo:off   # rellena fibra, sal, ingredientes, alérgenos y NOVA de los envasados ya importados (Open Food Facts)
npm run catalogo:etiquetas   # etiqueta por palabras clave los alimentos sin revisar (calidad de la dieta); va DESPUÉS de db:seed. Con `-- --rehacer` repasa también lo ya etiquetado (menos el catálogo base), tras cambiar las reglas
npm run stt:modelo     # descarga el modelo de voz (Parakeet v3, ~490 MB) a data/models; `npm run stt -- nota.webm` lo prueba
npm run user -- lista  # usuarios: lista · crear --email E [--admin] · password <usuario> · email · admin · cerrar-sesiones
npm run juez -- exportar|importar   # juez externo (Claude Code); contra prod: infrastructure/prod/juez-externo.sh (skill juez-externo)
```

## Convenciones

- Código, comentarios e interfaz en español; identificadores en inglés.
- Cada fichero empieza con un comentario que dice para qué sirve.
- Un cambio de comportamiento lleva su test (`*/tests/*.test.ts`). Los de integración usan el PostgreSQL real.
- Una decisión de diseño nueva se anota en `docs/DECISIONES.md`.
- `AGENT_MODE=mock` sustituye a Claude por una respuesta fija: es lo que usan los tests.
