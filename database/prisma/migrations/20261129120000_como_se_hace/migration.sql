-- «Cómo se hace» de un ejercicio (pasos cortos). Solo añade una columna.
ALTER TABLE "ExerciseCatalog" ADD COLUMN "howTo" TEXT[] DEFAULT ARRAY[]::TEXT[];
