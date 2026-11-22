-- CreateTable
CREATE TABLE "TraceStep" (
    "id" TEXT NOT NULL,
    "turnId" TEXT NOT NULL,
    "parentId" TEXT,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "model" TEXT,
    "input" TEXT,
    "output" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheReadTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheWriteTokens" INTEGER NOT NULL DEFAULT 0,
    "costUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "ok" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "TraceStep_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TraceStep_turnId_startedAt_idx" ON "TraceStep"("turnId", "startedAt");
