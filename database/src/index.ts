// Único punto de acceso a Prisma. Nadie fuera de `services/` debería importar esto.
import { PrismaClient, Prisma } from '@prisma/client';

// Transacciones: hasta 10 s para conseguir conexión (por defecto son 2 s, y una ráfaga de peticiones simultáneas con el
// pool frío los agotaba → 500) y 15 s para terminar (las escrituras sobre una misma sesión hacen cola con su bloqueo).
export const prisma = new PrismaClient({ transactionOptions: { maxWait: 10_000, timeout: 15_000 } });
export { Prisma };
export type * from '@prisma/client';

/** Cliente dentro de una transacción: los servicios lo aceptan para componer escrituras atómicas. */
export type Tx = Prisma.TransactionClient;
