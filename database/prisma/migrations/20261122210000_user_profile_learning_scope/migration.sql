-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('MALE', 'FEMALE');

-- CreateEnum
CREATE TYPE "ActivityLevel" AS ENUM ('SEDENTARY', 'LIGHT', 'MODERATE', 'HIGH', 'VERY_HIGH');

-- CreateEnum
CREATE TYPE "GoalType" AS ENUM ('LOSE', 'MAINTAIN', 'GAIN');

-- CreateEnum
CREATE TYPE "LearningScope" AS ENUM ('FOOD', 'PERSONAL');

-- AlterTable
ALTER TABLE "LearningRecord" ADD COLUMN     "scope" "LearningScope" NOT NULL DEFAULT 'PERSONAL';

-- CreateTable
CREATE TABLE "UserProfile" (
    "userId" TEXT NOT NULL,
    "heightCm" INTEGER,
    "birthDate" TEXT,
    "sex" "Sex",
    "activityLevel" "ActivityLevel",
    "goalType" "GoalType",
    "restrictions" TEXT,
    "diet" TEXT,
    "notes" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Las reglas ya aceptadas que se escribieron como .md son de alimento (compartidas).
UPDATE "LearningRecord" SET "scope" = 'FOOD' WHERE "rulePath" IS NOT NULL;
