---
name: investigar-alimento
description: Cómo encontrar y elegir 3 fuentes web fiables con los valores nutricionales por 100 g de un alimento que no está en el catálogo, antes de llamar a save_researched_food.
---

# Investigar un alimento en la web

## Búsqueda

- Busca en español y con el estado: `calamar a la plancha valor nutricional 100 g`. Si salen pocas tablas,
  prueba en inglés (`grilled squid nutrition facts per 100g`).
- Para un producto de marca, busca la ficha del fabricante o del supermercado (`<marca> <producto> información
  nutricional`).

## Qué fuentes valen (en este orden de preferencia)

1. Tablas oficiales de composición: BEDCA (España), USDA FoodData Central, CIQUAL (Francia), tablas de
   universidades u hospitales.
2. Webs nutricionales con tabla por 100 g (FatSecret, Nutritionix, Cronometer, MyFitnessPal con datos
   verificados, Open Food Facts para envasados).
3. Ficha del fabricante o del supermercado (para productos de marca, es la primera).

No valen: recetas sin tabla, foros, valores "por ración" que no digan los gramos de la ración, ni una
web que copia a otra que ya tienes (deben ser **webs distintas**).

## Qué investigar exactamente

- **El aceite o la mantequilla de cocinar NO forman parte del alimento**: "acelgas rehogadas" se investiga como
  "Acelgas cocidas" y el aceite va como ingrediente aparte (el orquestador lo añade). Igual con salteados y planchas.
- **Estados equivalentes**: cocido = hervido = al vapor = "calor seco" (USDA "cooked, dry heat") para pescados y carnes
  hechos sin grasa. Valen indistintamente.
- **Si no aparece el estado pedido** tras 2-3 búsquedas, usa el estado base más cercano (crudo) y pon el estado real en
  el nombre ("Pescadilla cruda"); dilo en `reason` para que el orquestador ajuste los gramos.
- No te pases buscando: unas 3 búsquedas por alimento bastan. Siempre devuelves algo útil salvo que de verdad no exista.

## Los valores

- Siempre **por 100 g**. Si la fuente da "por ración" con su peso, convierte a 100 g (regla de tres) y dilo en el
  título ("FatSecret, ración de 85 g → 100 g"). Onzas: 1 oz = 28,35 g ("2,5 oz" = 70,9 g). Tazas o piezas sin peso: no.
- Los cuatro: kcal, proteína, hidratos, grasa. Si falta uno, esa fuente no vale.
- **Bebidas con alcohol** (cerveza, vino, licores, destilados): añade en cada fuente `alcoholVol`, la graduación en
  % vol de la etiqueta o de la ficha ("5,5 % vol" → 5.5). Sus kcal vienen sobre todo del alcohol, no de los macros:
  sin la graduación el sistema descarta la fuente. Los valores van por 100 ml, que aquí cuentan como 100 g.
- Copia los números tal cual (salvo esa conversión a 100 g); no redondees ni corrijas.
- Un dato de una tabla oficial sin hidratos (p. ej. pescado con "—") vale con hidratos = 0.

## Nombre del alimento

Genérico, en español, con el estado: "Calamar a la plancha", "Acelgas cocidas", "Ketchup". Con marca solo
si es un producto envasado concreto: "Ketchup (Heinz)".
