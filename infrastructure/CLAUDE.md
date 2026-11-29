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

## Producción: Oracle Cloud (`prod/`, desde el 22-11-2026)

Dirección: en `data/produccion.local.md` (fichero local, fuera de git) · máquina `ia-bots` (`~/.ssh/config`, Ubuntu ARM). La comparte con los bots
(`bot2-mongo`): no se tocan sus contenedores.

| Fichero | Qué es |
|---|---|
| `prod/Dockerfile` | Imagen única: API (127.0.0.1:4200, interna) + web (3200). Al arrancar aplica migraciones |
| `prod/docker-compose.yml` | Proyecto `nutrition`: `db` (PostgreSQL, sin puertos), `app`, `caddy` (único con puertos: 80/443) |
| `prod/Caddyfile` | HTTPS automático (Let's Encrypt) y proxy con SSE sin búfer |
| `prod/deploy.sh` | `npm run deploy`: `git archive HEAD` → SSH → `docker compose up -d --build` → espera a `/api/health` → dentro del contenedor, `npm run db:seed` y `npm run catalogo:etiquetas` (idempotentes; enseña su última línea y aborta con error si fallan). **Solo sube lo que tiene commit** |
| `prod/juez-externo.sh` | Juez externo desde el portátil: `exportar` trae casos y fotos a `data/juez-externo/`, `importar` sube las notas (skill `juez-externo`) |
| `prod/backup.sh` | Copia diaria a `~/nutrition-ai/backups/`: `pg_dump` (14 días) y un `tar` de fotos y reglas aprendidas (3 días). Lo lanza el timer de systemd `nutrition-backup.timer` (04:30 UTC) |
| `prod/traer-copias.sh` | `npm run backup:traer [-- --nueva]`: trae la última copia al portátil (`data/backups-prod/`). Es la única copia fuera del servidor |
| `prod/instalar-copia-semanal.ps1` | Tarea de Windows «Nutrition AI - copia semanal»: lanza `traer-copias.sh` los domingos a las 11:00 (`-Quitar` la elimina). Log en `logs/copia-semanal.log` |

Notas de voz: el modelo vive en el host, en `~/nutrition-ai/models` (montado de solo lectura en `/app/data/models`). Se
descarga una vez con `bash ~/nutrition-ai/app/infrastructure/stt-modelo.sh ~/nutrition-ai/models`. Si falta, no hay micrófono.

En el servidor: `~/nutrition-ai/app/` (código, se reemplaza en cada despliegue), `~/nutrition-ai/.env` (secretos,
permisos 600, no está en git) y `~/nutrition-ai/backups/`. Fotos, reglas aprendidas y logs en volúmenes de Docker.
Langfuse no está en el servidor (claves vacías); el Monitor propio funciona igual.

```
ssh ia-bots
cd ~/nutrition-ai/app/infrastructure/prod
alias dc='sudo docker compose --env-file ~/nutrition-ai/.env'
dc ps                                   # estado
dc logs -f --tail 100 app               # logs en vivo
dc exec app npm run user -- lista       # usuarios (crear, password… igual que en local)
dc exec -T app npm run catalogo:etiquetas -- --rehacer   # tras cambiar las reglas de etiquetado: repasa lo ya etiquetado (el despliegue NO lo hace)
dc restart app
```
