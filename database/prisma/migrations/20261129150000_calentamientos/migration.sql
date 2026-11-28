-- Calentamientos en el catálogo de ejercicios. Solo añade una columna.
ALTER TABLE "ExerciseCatalog" ADD COLUMN "warmup" BOOLEAN NOT NULL DEFAULT false;
