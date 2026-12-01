-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "discordAssignRole" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "discordGuildId" TEXT;
