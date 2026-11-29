-- Vigencia de la rutina: último día en que vale (null = sin fecha de fin).
ALTER TABLE "Routine" ADD COLUMN "endsOn" TEXT;
