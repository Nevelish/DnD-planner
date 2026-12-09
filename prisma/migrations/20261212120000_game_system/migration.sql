-- CreateEnum
CREATE TYPE "GameSystem" AS ENUM ('DND5E', 'PF2E');

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "gameSystem" "GameSystem" NOT NULL DEFAULT 'DND5E';

