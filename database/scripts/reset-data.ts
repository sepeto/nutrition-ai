// Borra los datos de uso (comidas, sesiones de ejercicio, chat, pesos, aprendizajes) y deja usuario, objetivos, rutina y catálogos.
// Útil para empezar limpio tras hacer pruebas:  npm run db:reset-data
//
// NO borra AgentRun ni JudgeVerdict: son el registro del dinero gastado en la API, y ese gasto es real
// aunque la comida fuera de prueba. Borrarlos descuadra la pestaña de gasto con la factura de Anthropic.
import { prisma } from '../src/index';

const counts = await prisma.$transaction([
  prisma.mealCorrection.deleteMany(),
  prisma.mealItem.deleteMany(),
  prisma.meal.deleteMany(),
  prisma.dailySummary.deleteMany(),
  prisma.workoutEntry.deleteMany(),
  prisma.workout.deleteMany(),
  prisma.chatMessage.deleteMany(),
  prisma.learningRecord.deleteMany(),
  prisma.weightLog.deleteMany(),
]);
console.log('Filas borradas:', counts.map((c) => c.count).join(', '));
await prisma.$disconnect();
