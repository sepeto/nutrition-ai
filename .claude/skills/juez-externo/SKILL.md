---
name: juez-externo
description: Evalúa con Claude Code (suscripción, sin gastar API) el trabajo de los agentes de Nutrition AI en producción —sobre todo Food Vision con fotos— con las mismas rúbricas que los jueces de la app, y guarda las notas en el panel de eficacia como «<modelo> · claude-code». Usar cuando el usuario diga "evalúa las fotos de hoy", "juez externo", "puntúa los últimos registros", "audita a food-vision", "compara el juez Haiku con Fable".
---

# Juez externo (Claude Code como juez)

Haces de juez de la app sin pasar por la API: lees el caso, miras la foto y pones nota con la rúbrica del agente.
Solo se lanza **cuando el usuario lo pide** en una sesión (nunca programado ni con `claude -p` desde el servidor).

## 1. Traer los casos

Desde la raíz del repo (`FOOD_Claude_SDK/`):

```bash
bash infrastructure/prod/juez-externo.sh exportar --agente food-vision            # últimas 24 h, sin nota externa
bash infrastructure/prod/juez-externo.sh exportar --horas 72                        # todos los agentes juzgados
bash infrastructure/prod/juez-externo.sh exportar --turno <turnId> --rehacer        # uno concreto, aunque ya tenga nota
```

Imprime la carpeta local (`data/juez-externo/<fecha-hora>/`, fuera de git). Dentro: `casos.json` (índice) y una
subcarpeta por ejecución con `caso.md` y `foto-N.jpg`. La exportación necesita que el script esté desplegado (`npm run deploy`).

## 2. Puntuar cada caso

Por cada subcarpeta: lee `caso.md` y **abre las fotos con Read** antes de puntuar. Aplica la rúbrica que trae el caso
tal cual (misma escala 0-10 que los jueces de la app, para que sean comparables).

- La sección «Correcciones posteriores del usuario» es la verdad: si el usuario corrigió el alimento principal o los
  gramos del ingrediente más calórico, eso pesa como dice la rúbrica aunque la foto fuera difícil.
- Juzga lo que el agente pudo ver: en una foto en penumbra, avisar de la duda cuenta a favor (apartado de honestidad).
- Lo que quedó registrado lo decidió el orquestador; la nota es del agente del caso (p. ej. Food Vision).
- Justificación de 1-3 frases, en español, citando el acierto o fallo concreto (ingrediente y gramos).

## 3. Guardar las notas

Escribe `<carpeta>/notas.json`:

```json
[{ "agentRunId": "<nombre de la subcarpeta>", "score": 6.5, "rationale": "…" }]
```

y súbelo:

```bash
bash infrastructure/prod/juez-externo.sh importar <modelo> data/juez-externo/<fecha-hora>/notas.json
```

`<modelo>` es **el id del modelo con el que corre esta sesión** (lo dice tu prompt de sistema: p. ej. `claude-opus-5-5`,
`claude-fable-5-2`). No pongas otro: la etiqueta sirve para comparar jueces y tiene que ser verdad.

Re-evaluar una ejecución sustituye su nota externa anterior. Las notas aparecen en Monitor → Eficacia.

## 4. Informe al usuario

Tabla corta por caso: modelo del agente, tu nota, la del juez de la app si la hay (consúltala en el panel o en
`JudgeVerdict`) y el fallo principal. Cierra con un patrón si lo hay (p. ej. "infravalora el aceite en salteados")
y, si se repite, sugiere una regla o un cambio de modelo; no lo apliques sin que el usuario lo pida.
