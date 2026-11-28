-- Partes dentro de cada músculo y estiramientos en el catálogo de ejercicios. Solo añade columnas.
ALTER TABLE "ExerciseCatalog" ADD COLUMN "parts" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ExerciseCatalog" ADD COLUMN "stretch" BOOLEAN NOT NULL DEFAULT false;
