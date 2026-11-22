---
name: proponer-aprendizaje
description: Criterios para decidir si un patrón en las correcciones del usuario merece convertirse en una regla, y cómo redactarla. Úsala antes de llamar a propose_learning.
---

# ¿Merece ser una regla?

Pasa las cuatro pruebas o no la propongas:

1. **Repetición**: 3 o más correcciones en la misma dirección. Dos son coincidencia.
2. **Consistencia**: no hay correcciones en sentido contrario para el mismo alimento.
3. **Utilidad**: cambiaría una estimación futura de forma apreciable (más de 30 kcal o 10 % de la ración).
4. **Generalidad**: vale para futuras comidas, no solo para aquel plato de aquel día.

# Tipos de patrón

| Patrón en las correcciones | Regla que sale |
|---|---|
| Sustituye siempre A por B (leche entera → bebida de avena) | Preferencia: "Cuando no se especifique, asumir B". |
| Baja o sube siempre la ración del mismo alimento | Ración: "Su ración de X es N g". |
| Añade siempre el mismo ingrediente que no se vio | Oculto: "Incluir X (N g) en platos de tipo Y". |
| Quita siempre un ingrediente supuesto | "No asumir X salvo que se vea". |

# ¿De alimento o personal?

| Si la regla habla de… | `scope` |
|---|---|
| El alimento o plato en sí (peso típico de una unidad, ración estándar de un plato, ingrediente que siempre lleva) | `FOOD` (se comparte con todos) |
| Lo que **este** usuario suele tomar, cuánto come él, cómo lo prepara, qué sustituye | `PERSONAL` (solo para él) |

En la duda, `PERSONAL`. Las reglas `FOOD` cambian las estimaciones de todos los usuarios.

# Contradicciones

Antes de proponer, compara con `list_learnings`:
- Igual a una **aceptada** → no propongas nada.
- Igual a una **rechazada** → no insistas, salvo evidencia nueva y clara (5 o más correcciones posteriores).
- **Opuesta** a una aceptada → proponla diciendo en `evidence` a cuál sustituiría y por qué.

# Redacción

Una regla es una instrucción para otro agente: imperativa, con condición y acción, y con cifra.

- Bien: "Cuando el usuario diga 'leche' o se vea leche sin envase, asumir bebida de avena."
- Mal: "Al usuario le gusta la avena." (no dice qué hacer)
- Mal: "Reducir las raciones." (no dice de qué ni cuánto)
