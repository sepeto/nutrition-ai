// Siembra idempotente: primer usuario (administrador, aún sin contraseña), objetivo por defecto y catálogo base.
// La contraseña se pone después con `npm run user -- password <id>` (el hash vive en services/auth.ts).
// Valores por 100 g redondeados a partir de tablas públicas de composición (BEDCA / USDA FoodData Central).
import { prisma } from '../src/index';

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

export const normalize = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9% ]/g, ' ').replace(/\s+/g, ' ').trim();

async function main() {
  let user = await prisma.user.findFirst();
  if (!user) user = await prisma.user.create({ data: { name: 'Joseba', isAdmin: true } });

  const goal = await prisma.userGoal.findFirst({ where: { userId: user.id, validTo: null } });
  if (!goal) await prisma.userGoal.create({ data: { userId: user.id, kcal: 2200, proteinG: 150, carbsG: 230, fatG: 70 } });

  for (const [name, kcal100, protein100, carbs100, fat100] of FOODS) {
    const normalizedName = normalize(name);
    await prisma.foodCatalog.upsert({
      where: { normalizedName },
      update: { kcal100, protein100, carbs100, fat100 },
      create: { name, normalizedName, kcal100, protein100, carbs100, fat100, source: 'CATALOG' },
    });
  }
  console.log(`Seed OK · usuario ${user.name} · ${FOODS.length} alimentos`);
  if (!user.passwordHash) console.log(`Para poder entrar: npm run user -- email ${user.id} <tu-email>  y  npm run user -- password ${user.id}`);
}

main().finally(() => prisma.$disconnect());
