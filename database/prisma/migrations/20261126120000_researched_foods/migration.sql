-- Alimentos investigados en la web: valores = media de varias fuentes, que se guardan con sus enlaces.
ALTER TYPE "FoodSource" ADD VALUE 'RESEARCHED';
ALTER TABLE "FoodCatalog" ADD COLUMN "sources" JSONB;
