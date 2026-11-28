-- Calidad de la dieta: etiquetas del alimento, plantas que lleva, graduación alcohólica y seis micronutrientes por 100 g.

-- AlterTable
ALTER TABLE "FoodCatalog" ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "plants" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "tagsReviewed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "alcoholVol" DOUBLE PRECISION,
ADD COLUMN     "iron100" DOUBLE PRECISION,
ADD COLUMN     "calcium100" DOUBLE PRECISION,
ADD COLUMN     "vitB12100" DOUBLE PRECISION,
ADD COLUMN     "vitD100" DOUBLE PRECISION,
ADD COLUMN     "potassium100" DOUBLE PRECISION,
ADD COLUMN     "magnesium100" DOUBLE PRECISION;
