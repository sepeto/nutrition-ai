// Siembra idempotente: primer usuario (administrador, aún sin contraseña), objetivo por defecto, catálogo base de
// alimentos y catálogo base de ejercicios (`exercises.ts`).
// La contraseña se pone después con `npm run user -- password <id>` (el hash vive en services/auth.ts).
// Valores por 100 g redondeados a partir de tablas públicas de composición (BEDCA / USDA FoodData Central).
// Cada alimento lleva además su calidad (`QUALITY`): grado NOVA, etiquetas, plantas y seis micronutrientes.
import { prisma } from '../src/index';
import { EXERCISES } from './exercises';

// [nombre, kcal, proteína, hidratos, grasa]
const FOODS: [string, number, number, number, number][] = [
  ['Arroz blanco cocido', 130, 2.7, 28, 0.3], ['Arroz integral cocido', 123, 2.7, 25.6, 1],
  ['Pasta cocida', 158, 5.8, 31, 0.9], ['Pan blanco', 265, 9, 49, 3.2], ['Pan integral', 247, 13, 41, 3.4],
  ['Copos de avena', 389, 17, 66, 7], ['Patata cocida', 87, 1.9, 20, 0.1], ['Patatas fritas', 312, 3.4, 41, 15],
  ['Boniato asado', 90, 2, 21, 0.2], ['Quinoa cocida', 120, 4.4, 21, 1.9], ['Cuscús cocido', 112, 3.8, 23, 0.2],
  ['Lentejas cocidas', 116, 9, 20, 0.4], ['Garbanzos cocidos', 164, 8.9, 27, 2.6], ['Alubias cocidas', 127, 8.7, 23, 0.5],
  ['Pechuga de pollo a la plancha', 165, 31, 0, 3.6], ['Muslo de pollo asado', 209, 26, 0, 11],
  ['Pechuga de pavo', 135, 29, 0, 1.5], ['Ternera magra a la plancha', 217, 26, 0, 12], ['Carne picada de ternera', 250, 26, 0, 15],
  ['Lomo de cerdo', 242, 27, 0, 14], ['Jamón serrano', 241, 31, 0, 13], ['Jamón cocido', 115, 19, 1.5, 3.5],
  ['Chorizo', 455, 24, 2, 38], ['Salmón al horno', 208, 20, 0, 13], ['Atún al natural', 116, 26, 0, 1],
  ['Atún en aceite escurrido', 198, 29, 0, 8], ['Merluza', 86, 17, 0, 1.8], ['Bacalao', 82, 18, 0, 0.7],
  ['Gambas cocidas', 99, 24, 0.2, 0.3], ['Huevo cocido', 155, 13, 1.1, 11], ['Huevo frito', 196, 14, 0.8, 15],
  ['Tortilla de patata', 160, 6.5, 10, 10.5], ['Tortilla francesa', 154, 11, 0.6, 12],
  ['Leche entera', 61, 3.2, 4.8, 3.3], ['Leche semidesnatada', 46, 3.3, 4.8, 1.6], ['Bebida de avena', 46, 1, 6.7, 1.5],
  ['Bebida de soja', 33, 2.9, 1.8, 1.6], ['Yogur natural', 61, 3.5, 4.7, 3.3], ['Yogur griego natural', 97, 9, 3.6, 5],
  ['Queso fresco batido', 46, 8, 3.5, 0.2], ['Queso curado', 402, 25, 1.3, 33], ['Queso mozzarella', 280, 22, 2.2, 21],
  ['Requesón', 98, 11, 3.4, 4.3], ['Mantequilla', 717, 0.9, 0.1, 81], ['Aceite de oliva', 884, 0, 0, 100],
  ['Aguacate', 160, 2, 9, 15], ['Aceitunas', 115, 0.8, 6, 11], ['Nueces', 654, 15, 14, 65], ['Almendras', 579, 21, 22, 50],
  ['Cacahuetes', 567, 26, 16, 49], ['Crema de cacahuete', 588, 25, 20, 50], ['Hummus', 166, 8, 14, 10],
  ['Tomate', 18, 0.9, 3.9, 0.2], ['Lechuga', 15, 1.4, 2.9, 0.2], ['Pepino', 15, 0.7, 3.6, 0.1], ['Zanahoria', 41, 0.9, 10, 0.2],
  ['Cebolla', 40, 1.1, 9, 0.1], ['Pimiento rojo', 31, 1, 6, 0.3], ['Brócoli', 34, 2.8, 7, 0.4], ['Espinacas', 23, 2.9, 3.6, 0.4],
  ['Calabacín', 17, 1.2, 3.1, 0.3], ['Champiñones', 22, 3.1, 3.3, 0.3], ['Judías verdes', 31, 1.8, 7, 0.2], ['Maíz dulce', 86, 3.2, 19, 1.2],
  ['Plátano', 89, 1.1, 23, 0.3], ['Manzana', 52, 0.3, 14, 0.2], ['Naranja', 47, 0.9, 12, 0.1], ['Fresas', 32, 0.7, 7.7, 0.3],
  ['Uvas', 69, 0.7, 18, 0.2], ['Sandía', 30, 0.6, 7.6, 0.2], ['Melón', 34, 0.8, 8, 0.2], ['Kiwi', 61, 1.1, 15, 0.5],
  ['Arándanos', 57, 0.7, 14, 0.3], ['Pera', 57, 0.4, 15, 0.1], ['Mandarina', 53, 0.8, 13, 0.3],
  ['Chocolate negro 70%', 598, 7.8, 46, 43], ['Galletas María', 436, 7, 76, 11], ['Miel', 304, 0.3, 82, 0],
  ['Azúcar', 387, 0, 100, 0], ['Mermelada', 250, 0.4, 62, 0.1], ['Cereales de desayuno', 379, 7, 84, 1],
  ['Pizza margarita', 266, 11, 33, 10], ['Hamburguesa con pan', 254, 13, 24, 12], ['Croqueta', 215, 7, 21, 11],
  ['Gazpacho', 44, 0.9, 3.8, 2.8], ['Paella mixta', 158, 8, 19, 5.5], ['Ensaladilla rusa', 180, 3.5, 11, 13.5],
  ['Café solo', 2, 0.1, 0, 0], ['Zumo de naranja', 45, 0.7, 10, 0.2], ['Cerveza', 43, 0.5, 3.6, 0],
  ['Vino tinto', 85, 0.1, 2.6, 0], ['Refresco de cola', 42, 0, 10.6, 0], ['Proteína whey en polvo', 400, 80, 8, 6],
];

// [fibra, azúcares, grasa saturada, sal] por 100 g del mismo alimento. Valores de referencia de las mismas tablas
// (BEDCA / USDA), redondeados; la sal es la del alimento tal como se suele comer (el pan y los embutidos la llevan,
// la carne y la verdura sin cocinar apenas). Son orientativos: sirven para sumar el día, no para una dieta clínica.
const EXTRAS: Record<string, [number, number, number, number]> = {
  'Arroz blanco cocido': [0.4, 0.1, 0.1, 0], 'Arroz integral cocido': [1.6, 0.2, 0.3, 0], 'Pasta cocida': [1.8, 0.6, 0.2, 0], 'Pan blanco': [2.7, 5, 0.7, 1.2],
  'Pan integral': [7, 4, 0.7, 1.1], 'Copos de avena': [10.6, 1, 1.2, 0], 'Patata cocida': [1.8, 0.9, 0, 0], 'Patatas fritas': [3.8, 0.3, 2.3, 0.5],
  'Boniato asado': [3.3, 6.5, 0.1, 0.1], 'Quinoa cocida': [2.8, 0.9, 0.2, 0], 'Cuscús cocido': [1.4, 0.1, 0, 0], 'Lentejas cocidas': [7.9, 1.8, 0.1, 0],
  'Garbanzos cocidos': [7.6, 4.8, 0.3, 0], 'Alubias cocidas': [6.4, 0.3, 0.1, 0], 'Pechuga de pollo a la plancha': [0, 0, 1, 0.2], 'Muslo de pollo asado': [0, 0, 3, 0.2],
  'Pechuga de pavo': [0, 0, 0.4, 0.2], 'Ternera magra a la plancha': [0, 0, 4.7, 0.2], 'Carne picada de ternera': [0, 0, 5.9, 0.2], 'Lomo de cerdo': [0, 0, 5, 0.2],
  'Jamón serrano': [0, 0, 4.5, 5], 'Jamón cocido': [0, 1, 1.2, 2], 'Chorizo': [0, 1, 14, 3.2], 'Salmón al horno': [0, 0, 2.5, 0.2],
  'Atún al natural': [0, 0, 0.3, 0.9], 'Atún en aceite escurrido': [0, 0, 1.5, 1], 'Merluza': [0, 0, 0.3, 0.3], 'Bacalao': [0, 0, 0.1, 0.2],
  'Gambas cocidas': [0, 0, 0.1, 1], 'Huevo cocido': [0, 1.1, 3.3, 0.3], 'Huevo frito': [0, 0.4, 4.3, 0.5], 'Tortilla de patata': [1, 1, 2, 0.8],
  'Tortilla francesa': [0, 0.3, 3.5, 0.6], 'Leche entera': [0, 4.8, 1.9, 0.1], 'Leche semidesnatada': [0, 4.8, 1, 0.1], 'Bebida de avena': [0.8, 4, 0.2, 0.1],
  'Bebida de soja': [0.5, 1, 0.3, 0.1], 'Yogur natural': [0, 4.7, 2.1, 0.1], 'Yogur griego natural': [0, 3.6, 3.2, 0.1], 'Queso fresco batido': [0, 3.5, 0.1, 0.1],
  'Queso curado': [0, 0.5, 21, 1.8], 'Queso mozzarella': [0, 1, 13, 0.7], 'Requesón': [0, 2.7, 1.7, 0.9], 'Mantequilla': [0, 0.1, 51, 0],
  'Aceite de oliva': [0, 0, 14, 0], 'Aguacate': [6.7, 0.7, 2.1, 0], 'Aceitunas': [3.2, 0, 1.4, 3.9], 'Nueces': [6.7, 2.6, 6.1, 0],
  'Almendras': [12.5, 4.4, 3.8, 0], 'Cacahuetes': [8.5, 4.7, 6.8, 0], 'Crema de cacahuete': [6, 9, 10, 1], 'Hummus': [6, 0.3, 1.4, 1],
  'Tomate': [1.2, 2.6, 0, 0], 'Lechuga': [1.3, 0.8, 0, 0], 'Pepino': [0.5, 1.7, 0, 0], 'Zanahoria': [2.8, 4.7, 0, 0.2],
  'Cebolla': [1.7, 4.2, 0, 0], 'Pimiento rojo': [2.1, 4.2, 0, 0], 'Brócoli': [2.6, 1.7, 0.1, 0.1], 'Espinacas': [2.2, 0.4, 0.1, 0.2],
  'Calabacín': [1, 2.5, 0.1, 0], 'Champiñones': [1, 2, 0.1, 0], 'Judías verdes': [2.7, 3.3, 0.1, 0], 'Maíz dulce': [2, 6.3, 0.2, 0],
  'Plátano': [2.6, 12.2, 0.1, 0], 'Manzana': [2.4, 10.4, 0, 0], 'Naranja': [2.4, 9.4, 0, 0], 'Fresas': [2, 4.9, 0, 0],
  'Uvas': [0.9, 15.5, 0.1, 0], 'Sandía': [0.4, 6.2, 0, 0], 'Melón': [0.9, 7.9, 0.1, 0], 'Kiwi': [3, 9, 0, 0],
  'Arándanos': [2.4, 10, 0, 0], 'Pera': [3.1, 9.8, 0, 0], 'Mandarina': [1.8, 10.6, 0, 0], 'Chocolate negro 70%': [10.9, 24, 24.5, 0.1],
  'Galletas María': [2.5, 22, 5, 0.8], 'Miel': [0.2, 82, 0, 0], 'Azúcar': [0, 100, 0, 0], 'Mermelada': [1, 49, 0, 0.1],
  'Cereales de desayuno': [3.3, 9.5, 0.2, 1.3], 'Pizza margarita': [2.3, 3.6, 4.5, 1.4], 'Hamburguesa con pan': [1.5, 4, 4.6, 1.1], 'Croqueta': [1.2, 2, 3.5, 1.1],
  'Gazpacho': [1, 3, 0.4, 0.6], 'Paella mixta': [0.8, 0.8, 1.2, 0.8], 'Ensaladilla rusa': [1.5, 1.5, 2, 0.9], 'Café solo': [0, 0, 0, 0],
  'Zumo de naranja': [0.2, 8.4, 0, 0], 'Cerveza': [0, 0, 0, 0], 'Vino tinto': [0, 0.6, 0, 0], 'Refresco de cola': [0, 10.6, 0, 0],
  'Proteína whey en polvo': [0, 6, 3.5, 0.5],
};

// Calidad de la dieta, a mano para el catálogo base. Por alimento:
// [NOVA, etiquetas, plantas, hierro mg, calcio mg, B12 µg, vitamina D µg, potasio mg, magnesio mg] por 100 g.
// · NOVA (grado de procesado, 1-4): 1 sin procesar, 2 ingrediente culinario, 3 procesado, 4 ultraprocesado. Los platos
//   caseros (alimentos + aceite y sal) van como 3; embutidos con aditivos, bollería, refrescos y polvos, como 4.
// · Etiquetas: lista cerrada de `shared` (FOOD_TAGS). FRUIT_VEG = cuenta para «5 al día» (la patata, el zumo y las
//   aceitunas no); OILY_FISH = pescado azul por especie (el atún en lata incluido).
// · Plantas: las que cuentan para la variedad semanal (verduras, frutas, legumbres, cereales INTEGRALES, frutos secos,
//   semillas). Los cereales refinados, el aceite, el café y el zumo no cuentan.
// · Micronutrientes: valores de tablas de composición (USDA FoodData Central / BEDCA), redondeados y ORIENTATIVOS: varían
//   con la variedad, la marca y el cocinado. `null` = no hay un valor de tabla fiable (platos compuestos, productos que
//   según la marca van enriquecidos o no): mejor «no se sabe» que un número inventado. No sirven para una dieta clínica.
type Tag = 'FRUIT_VEG' | 'LEGUME' | 'WHOLE_GRAIN' | 'NUTS_SEEDS' | 'OILY_FISH' | 'FERMENTED' | 'ALCOHOL';
type N = number | null;
const FV: Tag[] = ['FRUIT_VEG'];
const QUALITY: Record<string, [number, Tag[], string[], N, N, N, N, N, N]> = {
  'Arroz blanco cocido': [1, [], [], 0.2, 10, 0, 0, 35, 12], 'Arroz integral cocido': [1, ['WHOLE_GRAIN'], ['arroz integral'], 0.5, 10, 0, 0, 79, 43],
  'Pasta cocida': [1, [], [], 0.5, 7, 0, 0, 44, 18], 'Pan blanco': [3, [], [], 1.6, 56, 0, 0, 115, 25],
  'Pan integral': [3, ['WHOLE_GRAIN'], ['trigo integral'], 2.5, 54, 0, 0, 250, 76], 'Copos de avena': [1, ['WHOLE_GRAIN'], ['avena'], 4.3, 52, 0, 0, 362, 138],
  'Patata cocida': [1, [], ['patata'], 0.3, 5, 0, 0, 379, 22], 'Patatas fritas': [3, [], ['patata'], 0.8, 18, 0, 0, 579, 35],
  'Boniato asado': [1, FV, ['boniato'], 0.7, 38, 0, 0, 475, 27], 'Quinoa cocida': [1, ['WHOLE_GRAIN'], ['quinoa'], 1.5, 17, 0, 0, 172, 64],
  'Cuscús cocido': [1, [], [], 0.4, 8, 0, 0, 58, 8], 'Lentejas cocidas': [1, ['LEGUME'], ['lenteja'], 3.3, 19, 0, 0, 369, 36],
  'Garbanzos cocidos': [1, ['LEGUME'], ['garbanzo'], 2.9, 49, 0, 0, 291, 48], 'Alubias cocidas': [1, ['LEGUME'], ['alubia'], 3.7, 90, 0, 0, 560, 63],
  'Pechuga de pollo a la plancha': [1, [], [], 1, 15, 0.3, 0.1, 256, 29], 'Muslo de pollo asado': [1, [], [], 1.3, 12, 0.3, 0.1, 240, 24],
  'Pechuga de pavo': [1, [], [], 0.7, 9, 0.6, 0.1, 249, 32], 'Ternera magra a la plancha': [1, [], [], 2.6, 12, 2.5, 0.1, 330, 23],
  'Carne picada de ternera': [1, [], [], 2.5, 20, 2.6, 0.1, 310, 20], 'Lomo de cerdo': [1, [], [], 0.9, 20, 0.7, 0.5, 380, 26],
  'Jamón serrano': [3, [], [], 2.3, 12, null, null, null, null], 'Jamón cocido': [4, [], [], 0.8, 8, 0.4, null, 287, 17],
  'Chorizo': [4, [], [], 1.6, 8, 2, null, 398, 18], 'Salmón al horno': [1, ['OILY_FISH'], [], 0.3, 15, 2.8, 13, 384, 30],
  'Atún al natural': [3, ['OILY_FISH'], [], 1.5, 17, 2.5, 1.2, 237, 27], 'Atún en aceite escurrido': [3, ['OILY_FISH'], [], 1.4, 13, 2.2, 6.7, 207, 31],
  'Merluza': [1, [], [], 1, 33, 1.1, null, 270, 25], 'Bacalao': [1, [], [], 0.4, 16, 0.9, 0.9, 413, 32],
  'Gambas cocidas': [1, [], [], 0.5, 70, 1.7, null, 259, 39], 'Huevo cocido': [1, [], [], 1.2, 50, 1.1, 2.2, 126, 10],
  'Huevo frito': [1, [], [], 1.9, 62, 1, 2.2, 152, 13], 'Tortilla de patata': [3, [], ['patata'], null, null, null, null, null, null],
  'Tortilla francesa': [1, [], [], 1.5, 48, 0.8, 1.7, 117, 11], 'Leche entera': [1, [], [], 0, 120, 0.4, 0.1, 150, 11],
  'Leche semidesnatada': [1, [], [], 0, 120, 0.4, 0, 155, 11], 'Bebida de avena': [4, [], [], null, null, null, null, null, null],
  'Bebida de soja': [3, [], [], 0.6, null, null, null, 118, 25], 'Yogur natural': [1, ['FERMENTED'], [], 0.1, 121, 0.4, 0.1, 155, 12],
  'Yogur griego natural': [1, ['FERMENTED'], [], 0, 100, 0.7, 0, 141, 11], 'Queso fresco batido': [1, [], [], 0.1, 100, null, 0, 130, 10],
  'Queso curado': [3, ['FERMENTED'], [], 0.6, 850, 1.5, 0.3, 100, 30], 'Queso mozzarella': [3, [], [], 0.4, 505, 2.3, 0.4, 76, 20],
  'Requesón': [3, [], [], 0.1, 83, 0.4, 0.1, 104, 8], 'Mantequilla': [2, [], [], 0, 24, 0.2, 1.5, 24, 2],
  'Aceite de oliva': [2, [], [], 0.6, 1, 0, 0, 1, 0], 'Aguacate': [1, FV, ['aguacate'], 0.6, 12, 0, 0, 485, 29],
  'Aceitunas': [3, [], ['aceituna'], 0.5, 52, 0, 0, 42, 11], 'Nueces': [1, ['NUTS_SEEDS'], ['nuez'], 2.9, 98, 0, 0, 441, 158],
  'Almendras': [1, ['NUTS_SEEDS'], ['almendra'], 3.7, 269, 0, 0, 733, 270], 'Cacahuetes': [1, ['NUTS_SEEDS'], ['cacahuete'], 4.6, 92, 0, 0, 705, 168],
  'Crema de cacahuete': [3, ['NUTS_SEEDS'], ['cacahuete'], 1.7, 49, 0, 0, 558, 168], 'Hummus': [3, ['LEGUME'], ['garbanzo', 'sesamo'], 2.4, 38, 0, 0, 228, 71],
  'Tomate': [1, FV, ['tomate'], 0.3, 10, 0, 0, 237, 11], 'Lechuga': [1, FV, ['lechuga'], 1, 33, 0, 0, 247, 14],
  'Pepino': [1, FV, ['pepino'], 0.3, 16, 0, 0, 147, 13], 'Zanahoria': [1, FV, ['zanahoria'], 0.3, 33, 0, 0, 320, 12],
  'Cebolla': [1, FV, ['cebolla'], 0.2, 23, 0, 0, 146, 10], 'Pimiento rojo': [1, FV, ['pimiento'], 0.4, 7, 0, 0, 211, 12],
  'Brócoli': [1, FV, ['brocoli'], 0.7, 47, 0, 0, 316, 21], 'Espinacas': [1, FV, ['espinaca'], 2.7, 99, 0, 0, 558, 79],
  'Calabacín': [1, FV, ['calabacin'], 0.4, 16, 0, 0, 261, 18], 'Champiñones': [1, FV, ['champinon'], 0.5, 3, 0, 0.2, 318, 9],
  'Judías verdes': [1, FV, ['judia verde'], 1, 37, 0, 0, 211, 25], 'Maíz dulce': [1, FV, ['maiz dulce'], 0.5, 2, 0, 0, 270, 37],
  'Plátano': [1, FV, ['platano'], 0.3, 5, 0, 0, 358, 27], 'Manzana': [1, FV, ['manzana'], 0.1, 6, 0, 0, 107, 5],
  'Naranja': [1, FV, ['naranja'], 0.1, 40, 0, 0, 181, 10], 'Fresas': [1, FV, ['fresa'], 0.4, 16, 0, 0, 153, 13],
  'Uvas': [1, FV, ['uva'], 0.4, 10, 0, 0, 191, 7], 'Sandía': [1, FV, ['sandia'], 0.2, 7, 0, 0, 112, 10],
  'Melón': [1, FV, ['melon'], 0.2, 9, 0, 0, 267, 12], 'Kiwi': [1, FV, ['kiwi'], 0.3, 34, 0, 0, 312, 17],
  'Arándanos': [1, FV, ['arandano'], 0.3, 6, 0, 0, 77, 6], 'Pera': [1, FV, ['pera'], 0.2, 9, 0, 0, 116, 7],
  'Mandarina': [1, FV, ['mandarina'], 0.2, 37, 0, 0, 166, 12], 'Chocolate negro 70%': [4, [], [], 11.9, 73, 0.3, 0, 715, 228],
  'Galletas María': [4, [], [], null, null, null, null, null, null], 'Miel': [2, [], [], 0.4, 6, 0, 0, 52, 2],
  'Azúcar': [2, [], [], 0.1, 1, 0, 0, 2, 0], 'Mermelada': [3, [], [], 0.5, 20, 0, 0, 77, 4],
  'Cereales de desayuno': [4, [], [], null, null, null, null, null, null], 'Pizza margarita': [3, [], [], null, 188, 0.4, null, 172, 24],
  'Hamburguesa con pan': [3, [], [], null, null, null, null, null, null], 'Croqueta': [3, [], [], null, null, null, null, null, null],
  'Gazpacho': [3, FV, ['tomate', 'pimiento', 'pepino', 'ajo'], null, null, null, null, null, null], 'Paella mixta': [3, [], [], null, null, null, null, null, null],
  'Ensaladilla rusa': [3, [], ['patata', 'zanahoria'], null, null, null, null, null, null], 'Café solo': [1, [], [], 0, 2, 0, 0, 49, 3],
  'Zumo de naranja': [1, [], [], 0.2, 11, 0, 0, 200, 11], 'Cerveza': [3, ['ALCOHOL'], [], 0, 4, 0, 0, 27, 6],
  'Vino tinto': [3, ['ALCOHOL'], [], 0.5, 8, 0, 0, 127, 12], 'Refresco de cola': [4, [], [], 0.1, 2, 0, 0, 2, 0],
  'Proteína whey en polvo': [4, [], [], null, null, null, null, null, null],
};
// Graduación (% vol) de las bebidas con alcohol del catálogo base: de aquí salen las unidades de alcohol de la semana.
const ALCOHOL_VOL: Record<string, number> = { 'Cerveza': 5, 'Vino tinto': 13 };

export const normalize = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9% ]/g, ' ').replace(/\s+/g, ' ').trim();

async function main() {
  let user = await prisma.user.findFirst();
  if (!user) user = await prisma.user.create({ data: { name: 'Joseba', isAdmin: true } });

  const goal = await prisma.userGoal.findFirst({ where: { userId: user.id, validTo: null } });
  if (!goal) await prisma.userGoal.create({ data: { userId: user.id, kcal: 2200, proteinG: 150, carbsG: 230, fatG: 70 } });

  let kept = 0;
  for (const [name, kcal100, protein100, carbs100, fat100] of FOODS) {
    const normalizedName = normalize(name);
    const [fiber100, sugars100, satFat100, salt100] = EXTRAS[name] ?? [null, null, null, null];
    const q = QUALITY[name];
    if (!q) throw new Error(`Falta la calidad (NOVA, etiquetas, micronutrientes) de "${name}" en QUALITY`);
    const [novaGroup, tags, plants, iron100, calcium100, vitB12100, vitD100, potassium100, magnesium100] = q;
    const fillable = { fiber100, sugars100, satFat100, salt100, novaGroup, alcoholVol: ALCOHOL_VOL[name] ?? null, iron100, calcium100, vitB12100, vitD100, potassium100, magnesium100 };
    const labels = { tags, plants, tagsReviewed: true };
    const values = { kcal100, protein100, carbs100, fat100, ...fillable, ...labels };
    const existing = await prisma.foodCatalog.findUnique({ where: { normalizedName } });
    if (!existing) {
      await prisma.foodCatalog.create({ data: { name, normalizedName, ...values, source: 'CATALOG' } });
    } else if (existing.source === 'CATALOG') {
      await prisma.foodCatalog.update({ where: { id: existing.id }, data: values });
    } else {
      // Alguien lo corrigió o lo investigó: sus macros mandan (y con ellos se calcularon comidas ya registradas).
      // Solo se rellenan los extras, el NOVA, la graduación y los micronutrientes que sigan sin dato, y las etiquetas
      // si nadie las ha revisado todavía (por eso la semilla va ANTES que `npm run catalogo:etiquetas`).
      kept++;
      const fill = Object.fromEntries(
        (Object.keys(fillable) as (keyof typeof fillable)[]).filter((k) => existing[k] === null && fillable[k] !== null).map((k) => [k, fillable[k]]),
      );
      const data = { ...fill, ...(existing.tagsReviewed ? {} : labels) };
      if (Object.keys(data).length) await prisma.foodCatalog.update({ where: { id: existing.id }, data });
    }
  }
  if (kept) console.log(`${kept} alimentos del catálogo base ya estaban corregidos o investigados: se respetan sus valores.`);

  // Ejercicios: misma política. Lo que ya no sea CATALOG (estimado por un agente y quizá ya usado en sesiones) no se pisa.
  for (const e of EXERCISES) {
    const normalizedName = normalize(e.name);
    const values = { kind: e.kind, met: e.met, secondsPerRep: e.secondsPerRep ?? 3, primaryMuscles: e.primary, secondaryMuscles: e.secondary, parts: e.parts, stretch: e.stretch, warmup: e.warmup ?? false, howTo: e.howTo ?? [], equipment: e.equipment };
    const existing = await prisma.exerciseCatalog.findUnique({ where: { normalizedName } });
    if (!existing) await prisma.exerciseCatalog.create({ data: { name: e.name, normalizedName, ...values, source: 'CATALOG' } });
    else if (existing.source === 'CATALOG') await prisma.exerciseCatalog.update({ where: { id: existing.id }, data: values });
    // Lo estimado por un agente conserva sus valores, pero las partes y «es un estiramiento» solo los sabe el catálogo.
    else await prisma.exerciseCatalog.update({ where: { id: existing.id }, data: { parts: e.parts, stretch: e.stretch, warmup: e.warmup ?? false, howTo: e.howTo ?? [] } });
  }
  console.log(`Seed OK · usuario ${user.name} · ${FOODS.length} alimentos · ${EXERCISES.length} ejercicios`);
  if (!user.passwordHash) console.log(`Para poder entrar: npm run user -- email ${user.id} <tu-email>  y  npm run user -- password ${user.id}`);
}

main().finally(() => prisma.$disconnect());
