-- Catálogo: fibra, azúcares, grasa saturada y sal por 100 g (fase 1) y datos de etiqueta de los envasados:
-- ingredientes, alérgenos, trazas y grado NOVA (fase 2). Todo opcional: null = no se sabe.
ALTER TABLE "FoodCatalog"
  ADD COLUMN "fiber100" DOUBLE PRECISION,
  ADD COLUMN "sugars100" DOUBLE PRECISION,
  ADD COLUMN "satFat100" DOUBLE PRECISION,
  ADD COLUMN "salt100" DOUBLE PRECISION,
  ADD COLUMN "ingredients" TEXT,
  ADD COLUMN "allergens" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "traces" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "novaGroup" INTEGER;
