---
name: registrar-comida
description: Procedimiento para registrar o corregir una comida con las herramientas de nutrición. Úsala antes de llamar a log_meal o a cualquier herramienta de corrección.
---

# Registrar una comida

1. **¿Se ha comido de verdad?** Foto, "he comido", "acabo de tomar", "ayer cené" → sí. "¿Qué tal
   si…?", "voy a cenar", una propuesta del coach → no se registra. Ante la duda, pregunta.
2. **Ingredientes con `foodId`.** Para cada ingrediente llama a `search_food` y usa el `id` de la
   mejor coincidencia. Solo si no hay nada parecido, envía `name` + `estimatedPer100`.
3. **Hora.** Si el usuario no dice cuándo, no envíes `eaten_at` (se usa ahora). Si dice "esta mañana"
   o "ayer a las 21", calcula la fecha con la fecha y hora actuales que te da el contexto del turno y
   envíala en ISO 8601 con desfase horario.
4. **Tipo.** BREAKFAST antes de las 11:30, LUNCH 12:30-16:30, DINNER desde las 20:00, SNACK el resto,
   salvo que el usuario lo diga.
5. **Foto.** Si la comida viene de una foto, pasa `photo_path` tal cual te lo dio el contexto.
6. Llama a `log_meal` **una sola vez** por comida. Devuelve los totales calculados: úsalos al responder.

# Corregir

1. `get_day` para localizar la comida y el `item_id` del ingrediente (la de hoy, salvo que diga otra fecha).
2. Aplica la herramienta mínima: `update_item_grams` (cantidad), `replace_item` (era otro alimento),
   `add_item` (faltaba algo), `remove_item` (sobraba), `delete_meal` (no era una comida real).
3. Confirma en una frase qué ha cambiado y el nuevo total.

Cada corrección queda trazada y alimenta al agente de aprendizaje: no "arregles" nada borrando y
volviendo a registrar la comida entera.
