# infrastructure/ — lo que corre en Docker

| Fichero | Qué levanta | Puerto | Comando |
|---|---|---|---|
| `docker-compose.yml` | PostgreSQL 17 de la app (proyecto `nutrition-ai`) | 5544 | `npm run db:up` |
| `langfuse/docker-compose.yml` | Langfuse completo (proyecto `langfuse`): web, worker, su PostgreSQL, ClickHouse, Redis, MinIO | 3000 | `npm run langfuse:up` |

- `langfuse/docker-compose.yml` es el oficial de Langfuse, sin modificar: para actualizarlo se sustituye el fichero.
- `langfuse/langfuse.env` (fuera de git) crea al arrancar la organización, el proyecto y las claves que usa
  la app. Entrada local: `admin@nutrition.local` / `nutrition-local`. Plantilla: `langfuse.env.example`.
- Langfuse es opcional: con `LANGFUSE_PUBLIC_KEY` vacía la app funciona igual y solo se pierden las trazas detalladas.
- Los datos viven en volúmenes de Docker. `down` los conserva; `down -v` los borra.

En esta máquina hay otros contenedores ajenos al proyecto (p. ej. `poc_v5_postgres`): no se tocan.

## Pasar a la nube

Nada del código depende de Docker. Hacen falta tres cosas, todas por variables de entorno:
un PostgreSQL (`DATABASE_URL`), un sitio para las fotos (nuevo driver de `ImageStorage` en
`services/storage.ts`, elegido con `STORAGE_DRIVER`) y, si se quiere, un Langfuse (`LANGFUSE_*`).
