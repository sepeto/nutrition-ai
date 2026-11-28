-- Gasto por usuario: cada ejecución de agente o juez guarda para quién se hizo (tope diario por persona).
-- Sin clave ajena a propósito: el registro de gasto no se borra aunque se borre el usuario.
ALTER TABLE "AgentRun" ADD COLUMN "userId" TEXT;
CREATE INDEX "AgentRun_userId_createdAt_idx" ON "AgentRun"("userId", "createdAt");

-- Lo ya registrado se atribuye por el mensaje de chat de su turno (los jueces comparten turnId con el turno).
UPDATE "AgentRun" r SET "userId" = m."userId"
FROM "ChatMessage" m
WHERE m."turnId" = r."turnId" AND r."userId" IS NULL;
