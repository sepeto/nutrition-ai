---
name: registrar-comida
description: Procedimiento para registrar o corregir una comida con las herramientas de nutrición. Úsala antes de llamar a log_meal o a cualquier herramienta de corrección.
---

# Registrar una comida

1. **¿Se ha comido de verdad?** Foto, "he comido", "acabo de tomar", "ayer cené" → sí. "¿Qué tal
   si…?", "voy a cenar", una propuesta del coach → no se registra. Ante la duda, pregunta.
2. **Ingredientes con `foodId`.** Para cada ingrediente llama a `search_food` y usa el `id` de la
   mejor coincidencia. Si no hay nada parecido, delega en `food-research` (todos los que falten a la vez) y usa
   los `food_id` que devuelve. Solo si eso falla, envía `name` + `estimated_per_100`.
3. **Hora.** Si el usuario no dice cuándo y lo está comiendo ahora, no envíes `eaten_at` (se usa ahora). Si dice
   cuándo o lo da a entender, calcula la hora con la fecha y hora actuales del contexto y envíala en ISO 8601 con
   desfase: "esta mañana" o "de desayuno" contado a mediodía → 08:30 de hoy; "a media mañana" → 11:00;
   "la comida" contada por la tarde → 14:30; "a media tarde" → 17:30; "ayer a las 21" → esa hora. Nunca registres
   un desayuno a la hora en que se manda el mensaje si es claramente más tarde.
   El día nutricional va de 7:00 a 7:00: lo de madrugada cuenta para el día anterior (el sistema lo hace solo).
4. **Tipo.** Pon el que diga el usuario ("de desayuno", "la cena"). Si no lo dice, omite `type`: el sistema
   lo deduce de la hora de `eaten_at`.
5. **Foto.** Si la comida viene de una foto, pasa `photo_path` tal cual te lo dio el contexto.
6. Llama a `log_meal` **una sola vez** por comida. Devuelve los totales calculados: úsalos al responder.
7. Si `log_meal` responde `not_logged` con `possible_duplicate_of`, ya hay una igual en las últimas 3 h: sigue
   su `action` (no dupliques sin que el usuario lo confirme).

# Corregir

1. `get_day` para localizar la comida y el `item_id` del ingrediente (la de hoy, salvo que diga otra fecha).
2. Aplica la herramienta mínima: `update_item_grams` (cantidad), `replace_item` (era otro alimento),
   `add_item` (faltaba algo), `remove_item` (sobraba), `delete_meal` (no era una comida real).
3. Confirma en una frase qué ha cambiado y el nuevo total.

Cada corrección queda trazada y alimenta al agente de aprendizaje: no "arregles" nada borrando y
volviendo a registrar la comida entera.
