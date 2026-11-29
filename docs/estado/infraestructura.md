# Estado · Infraestructura, despliegue y copias

Actualizado: 2026-11-29.
Vuelve al índice: [ESTADO.md](../ESTADO.md). Cada cifra lleva la fecha en que se midió.

## Funciona

- Producción en Oracle Cloud (máquina `ia-bots`): Docker con base de datos, app y Caddy con HTTPS automático.
- `npm run deploy` sube lo que tiene commit, aplica migraciones y espera a que responda. Último: `d0e9f98` (29-11).
- Copias: diaria en el servidor, previa a cada despliegue y semanal al portátil (domingos 11:00).
- Disco del servidor al 37 %, 62 GB libres (comprobado el 29-11).

## A medias

_Nada apuntado._

## Problemas abiertos

- No hay repositorio remoto: el código solo vive en el portátil y en el servidor (comprobado el 29-11).
- No hay CI ni se pasan los tests antes de desplegar.
- Respuestas 502 durante el despliegue: 12 contadas (29-11).
- Nadie vigila desde fuera si el servidor se cae.
- `npm run dev` no arranca la API en local (29-11).

## Pendiente sin tarea

- Repositorio remoto privado.
- Vigilante externo de caídas y tests antes de desplegar.

## Tareas de esta área

- [NUT-013](../../tareas/NUT-013-npm-run-dev-no-arranca-la-api.md) · backlog

## De dónde salen los datos

- `infrastructure/CLAUDE.md`.
- `docs/auditoria-2026-11-28.html`, `docs/auditoria-2026-11-29.html`.
