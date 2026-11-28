---
name: registrar-ejercicio
description: Procedimiento para registrar o corregir ejercicio hecho y para guardar la rutina semanal. Úsala antes de llamar a log_workout, update_workout_entry, delete_workout o set_routine.
---

# Registrar ejercicio

1. **¿Lo ha hecho de verdad?** "He hecho", "vengo de", "esta mañana corrí" → sí. "Mañana voy a…", "me toca…",
   una rutina o un plan → no se registra. Ante la duda, pregunta.
2. **Qué y cuánto.** Cada ejercicio va en minutos O en series × repeticiones, nunca las dos cosas:
   - "1 h de boxeo" → `minutes: 60`. "45 minutos de bici" → `minutes: 45`. "Media hora corriendo" → `minutes: 30`.
   - "3x15 flexiones" o "3 series de 15" → `sets: 3, reps: 15`. "Con mancuernas de 10 kg" → además `weight_kg: 10`.
   - Isométricos: "plancha 3 de 45 segundos" → `sets: 3, reps: 45` (las repeticiones son segundos).
   - Si falta la cantidad ("he hecho flexiones"), pregunta cuántas en una sola pregunta. No la inventes.
3. **Busca antes de estimar.** `search_exercise` por cada ejercicio (prueba sinónimos: "lagartijas" → "flexiones",
   "saco" → "boxeo con saco") y usa su `exercise_id`. Solo si no hay nada parecido, envía `name` + `estimate`
   (tipo, MET aproximado y músculos de la lista cerrada) y dilo en media frase.
4. **Una sola llamada a `log_workout`** con todos los ejercicios de la sesión. Si no fue ahora, pasa `performed_at`
   en ISO 8601 con desfase ("ayer por la tarde" → ayer a las 18:00).
5. **Nunca calcules calorías a mano.** Las de la sesión, los músculos y el balance vienen en la respuesta de
   `log_workout`: usa esas cifras. Si trae `note` (peso supuesto), díselo y ofrécele anotar su peso.

# Corregir

`get_day` para localizar la sesión (`workout_id`) y la entrada (`entry_id`). `update_workout_entry` cambia minutos,
series, repeticiones o carga; `delete_workout` quita una sesión que no existió. No borres y vuelvas a registrar
para cambiar una cifra.

# Rutinas

Una rutina es una plantilla por día de la semana (1 = lunes … 7 = domingo); no registra nada.

- Para guardarla: `search_exercise` de cada ejercicio y `set_routine` con TODOS los días (reemplaza a la anterior).
  Para cambiar solo un día, lee antes `get_routine` y reenvía el resto igual.
- "¿Qué me toca hoy?" → `get_routine` (`today`).
- "He hecho la rutina de hoy" → `get_routine` y registra con `log_workout` lo que aún no esté hecho (`done: false`).

# Límites

No des pautas médicas ni de lesiones (dolor, rehabilitación, qué hacer con una lesión): recomienda un profesional.
No generes planes de entrenamiento por tu cuenta: guarda la rutina que el usuario dicte.
