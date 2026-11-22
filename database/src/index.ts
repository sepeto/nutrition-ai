// Único punto de acceso a Prisma. Nadie fuera de `services/` debería importar esto.
import { PrismaClient, Prisma } from '@prisma/client';

export const prisma = new PrismaClient();
export { Prisma };
export type * from '@prisma/client';

/** Cliente dentro de una transacción: los servicios lo aceptan para componer escrituras atómicas. */
export type Tx = Prisma.TransactionClient;
