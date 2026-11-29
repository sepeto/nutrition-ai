# tareas/ — mini Jira del proyecto

Una tarea = un fichero `NUT-0xx-<slug>.md`. El tablero (`tablero.html`) y el índice en Markdown (`INDICE.md`) se generan a partir de ellos; no se editan a mano.
Lo que aún no está definido como tarea vive en `docs/OBJETIVOS.md`.
Tablero publicado: https://claude.ai/artifact/HWgxrbAPQMbdoYtH3AobMi (privado, se republica en el mismo enlace).

```
npm run tareas                          # regenera tablero.html e INDICE.md
npm run tareas -- lista                 # abiertas, ordenadas por RICE
npm run tareas -- siguiente-id
npm run tareas -- mover NUT-003 en-curso
npm run tareas -- cerrar NUT-003 "Resultado medido…"
```

Las propone la skill `tareas` de Claude Code (`.claude/skills/tareas`) a partir de lo que se habla y se descubre;
solo se crean cuando el usuario las aprueba.

## Formato

```markdown
---
id: NUT-010
titulo: "Título corto"
estado: backlog            # backlog · siguiente · en-curso · hecho · descartada
area: calidad              # calidad · velocidad · coste · limpieza · producto
impacto: alto              # alto · medio · bajo (beneficio para el usuario)
esfuerzo: S                # XS <1 h · S ≤ medio día · M 1-2 días · L >2 días
rice:
  reach: 8                 # 1-10: parte de turnos/usuarios que toca
  impact: 2                # 0,25 · 0,5 · 1 · 2 · 3
  confidence: 0.8          # 0,5 intuición · 0,8 hay datos · 1 medido
  effort: 0.5              # días de trabajo
creada: 2026-11-23
cerrada:
origen: "De qué conversación o hallazgo sale"
---

## Qué
## Por qué
## Resultado esperado
## Resultado              (se rellena al cerrar)
```

RICE = alcance × impacto × confianza ÷ esfuerzo. Sirve para ordenar, no es una verdad: si dos tareas están cerca,
decide el sentido común.
