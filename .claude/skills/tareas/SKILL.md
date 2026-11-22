---
name: tareas
description: Mini Jira de Nutrition AI (carpeta tareas/). Propone tareas nuevas a partir de lo hablado y descubierto en la conversación (fallos, mejoras, ideas, deudas), las crea SOLO cuando el usuario las aprueba, las mueve por el kanban (backlog, siguiente, en curso, hecho, descartada), las cierra con su resultado y republica el tablero. Usar cuando el usuario diga "apúntalo como tarea", "propón tareas", "qué tareas salen de esto", "mueve NUT-00X", "cierra la tarea", "cómo va el tablero", "qué hago ahora", y también por iniciativa propia al final de un análisis o hallazgo que deje trabajo pendiente (proponer, nunca crear sin aprobación).
---

# Tareas (mini Jira)

Todo vive en `tareas/` (raíz del repo `FOOD_Claude_SDK`). Lee `tareas/README.md` si necesitas el detalle del formato.

## 1. Proponer (por iniciativa propia o a petición)

Cuando una conversación deje trabajo pendiente (un fallo encontrado, una mejora medida, una idea que el usuario
quiere retomar), **propón** tareas antes de cerrar tu respuesta. No crees ficheros todavía.

1. Revisa las tareas existentes para no duplicar: `npm run tareas -- lista` y, si hace falta, `grep -ril "<tema>" tareas/`.
   Si ya existe, propón actualizarla en vez de crear otra.
2. Presenta cada propuesta así, breve:

   > **Propuesta: <título>** · área · impacto alto/medio/bajo · esfuerzo XS/S/M/L · RICE R×I×C÷E = puntuación
   > Qué: … · Por qué: … · Resultado esperado: …

3. Pregunta cuáles aprueba (todas, algunas, ninguna o con cambios). **Sin aprobación explícita no se crea nada.**

Criterios para puntuar (sé honesto, no infles):
- **Alcance** 1-10: parte de los turnos o usuarios que toca (10 = todos los mensajes; 8 = todas las fotos).
- **Impacto**: 0,25 mínimo · 0,5 bajo · 1 medio · 2 alto · 3 enorme (cambia la experiencia o el coste de forma clara).
- **Confianza**: 0,5 intuición · 0,8 hay datos que lo apoyan · 1 medido.
- **Esfuerzo** en días de trabajo (0,1 ≈ 1 h). Etiqueta: XS < 1 h · S ≤ medio día · M 1-2 días · L > 2 días.
- **Impacto** (etiqueta alto/medio/bajo) resume el beneficio para el usuario, independiente del esfuerzo.
- Áreas: `calidad` · `velocidad` · `coste` · `limpieza` · `producto`.

## 2. Crear las aprobadas

Por cada tarea aprobada:
1. `npm run tareas -- siguiente-id` → id.
2. Crea `tareas/<id>-<slug>.md` copiando la estructura de cualquier tarea existente (frontmatter + secciones
   `## Qué`, `## Por qué`, `## Resultado esperado`, `## Resultado` vacío). `estado: backlog` salvo que el usuario
   diga otra cosa, `creada:` fecha de hoy, `origen:` de qué conversación o hallazgo sale.
3. Escribe en español claro, con los datos concretos que motivan la tarea (cifras, ficheros, ejemplos).

## 3. Mover y cerrar

- `npm run tareas -- mover NUT-003 en-curso` (estados: backlog, siguiente, en-curso, hecho, descartada).
- Al terminar una tarea: `npm run tareas -- cerrar NUT-003 "<resultado medido>"`. El resultado dice qué cambió de
  verdad y con qué cifras; si no se pudo medir, dilo.
- Si al trabajar en una tarea cambian el alcance o el esfuerzo, corrige su `rice:` en el fichero.

## 4. Publicar el tablero

Tras cualquier cambio: `npm run tareas` regenera `tareas/tablero.html`, y después se republica en el mismo enlace
con la herramienta Artifact: `url` = https://claude.ai/artifact/HWgxrbAPQMbdoYtH3AobMi y `file_path` = `tareas/tablero.html`.
(Si es la primera vez en la sesión, léelo antes con `action: "read"` como pide la herramienta.)
Da el enlace al usuario en una línea.

## Qué no hacer

- No crear tareas sin aprobación, ni proponer veinte: 1-4 por hallazgo, las que de verdad merecen la pena.
- No duplicar: si una tarea existente cubre el tema, amplíala.
- No editar `tablero.html` a mano: se genera.
