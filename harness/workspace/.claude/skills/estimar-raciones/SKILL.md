---
name: estimar-raciones
description: Método para estimar los gramos de una comida a partir de una foto o de una descripción sin cantidades. Úsala siempre que haya que poner gramos a ojo.
---

# Estimar raciones

El error típico es sumar "una ración normal" por cada ingrediente: siete verduras salen siete raciones
aunque en la sartén haya una capa fina. Por eso el orden es **primero el total, luego el reparto**.

## 1. Mide con una referencia (obligatorio)

Busca en la foto algo de tamaño conocido y úsalo como regla. Di siempre cuál usaste.

| Referencia | Medida |
|---|---|
| Cuchara sopera / tenedor | 19-20 cm de largo; el cazo de la cuchara, 4 × 6 cm |
| Cucharilla de café | 13-14 cm |
| Cuchillo de mesa | 21-23 cm |
| Mechero | 8 × 2,5 cm |
| Móvil | 15 × 7 cm |
| Lata de refresco | 12 cm de alto, 6,6 cm de diámetro |
| Plato llano / de postre / hondo | 26-28 cm / 19-21 cm / 22-24 cm de diámetro |
| Sartén doméstica | 24-28 cm de diámetro de fondo |
| Bol de desayuno | 14-16 cm de diámetro |
| Patata frita congelada (bastón) | 7-8 mm de grosor, 6-8 cm de largo |
| Los propios trozos | guisante 7-8 mm · grano de arroz 6-7 mm · dado de ensaladilla 8-10 mm · champiñón entero 4-5 cm · gamba pelada 5-7 cm · huevo 5,5 × 4,5 cm |

Si no hay ningún objeto, usa los propios trozos de comida como regla. **Una foto muy cerca agranda**: si la comida
llena el encuadre, mide con el tamaño de sus trozos y no con la impresión general.

## 2. Calcula el total por volumen

1. **Superficie ocupada** por la comida (no la del recipiente): mídela en cm con la referencia.
2. **Grosor medio** de la capa: una capa de tiras o láminas salteadas son 1-1,5 cm; un montón, mide su altura.
3. **Volumen** = superficie × grosor × forma (0,5 para un montón en cúpula, 1 para una capa).
4. **Gramos** = volumen × densidad aparente:

| Tipo | g por cm³ |
|---|---|
| Verdura en tiras o láminas, salteada, con huecos | 0,35-0,5 |
| Hoja verde suelta (lechuga, rúcula) | 0,1-0,15 |
| Arroz, pasta, legumbre cocidos | 0,7-0,8 |
| Purés, ensaladilla, guisos espesos | 0,9-1 |
| Carne o pescado en pieza | 1,0-1,05 |
| Patatas fritas sueltas | 0,3-0,4 |

Ejemplos: plato llano de 26 cm con judías verdes salteadas en una capa que cubre un tercio del plato:
~180 cm² × 1,2 cm × 0,45 ≈ **95 g**. Una bola de puré de 8 cm de diámetro y 4 cm de alto:
~50 cm² × 4 × 0,5 × 0,95 ≈ **95 g**.

## 3. Reparte el total entre ingredientes

Reparte por la proporción visible de cada uno. La suma tiene que dar el total del paso 2. Luego compara con las
raciones habituales: **son un techo, no un punto de partida**. Si un ingrediente supera su ración habitual, vuelve a medir.

| Alimento | Ración habitual (cocinado, en el plato) |
|---|---|
| Arroz o pasta cocidos (guarnición / plato principal) | 150 g / 250-300 g |
| Legumbres cocidas (plato) | 250 g |
| Pechuga de pollo (un filete) | 120-180 g |
| Filete de ternera | 130-180 g |
| Lomo de salmón | 130-170 g |
| Huevo (una unidad, sin cáscara) | 50-55 g |
| Patata mediana cocida | 150-180 g |
| Verdura salteada (guarnición) | 80-150 g en total |
| Ensalada verde (plato) | 80-120 g de hoja |
| Tomate mediano | 120-150 g |
| Aguacate (medio, sin hueso ni piel) | 70-80 g |
| Queso (loncha / cuña pequeña) | 20 g / 30-40 g |
| Jamón serrano (loncha) | 15-20 g |
| Pan (trozo de barra, 5 cm) | 30-40 g |
| Fruta mediana (manzana, naranja, plátano pelado) | 150 / 180 / 110 g |
| Puñado de frutos secos | 25-30 g |
| Yogur (envase) | 125 g; griego 150-170 g |

## 4. Lo que no se ve

- **Aceite**: plancha 5 g por ración; salteado 8-10 g; frito, el alimento absorbe un 8-15 % de su peso;
  ensalada aliñada 10 g. Inclúyelo siempre como ingrediente aparte con confianza 0,5.
- **Verdura salteada** pierde un 20-40 % de agua: si la foto es en crudo y se come cocinada, cuenta el peso cocinado.
- **Comida en sartén u olla**: puede ser para más de una persona. Si el usuario no dice cuántos comen, estima el total
  y dilo en `notes` para que el orquestador pregunte.

## 5. Crudo frente a cocinado

Estima el peso **tal como está en el plato** y elige la entrada del catálogo en ese mismo estado
("arroz blanco cocido", no "arroz"). Si solo existe la versión en crudo: arroz y pasta ×2,5 al cocer,
legumbres ×2,3, carne y pescado pierden un 20-25 %.

## 6. Confianza

0,9 = envase con peso visible o cantidad dicha por el usuario · 0,8 = alimento entero y referencia
clara · 0,6-0,7 = referencia aproximada o mezclado · 0,5 o menos = sin referencia, oculto o tapado por salsa.
