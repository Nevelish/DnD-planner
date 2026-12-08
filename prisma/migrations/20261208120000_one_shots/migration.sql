-- CreateEnum
CREATE TYPE "CampaignKind" AS ENUM ('CAMPAIGN', 'ONE_SHOT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'ONE_SHOT_POSTED';
ALTER TYPE "NotificationType" ADD VALUE 'ONE_SHOT_SEAT';

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "characterNote" TEXT,
ADD COLUMN     "kind" "CampaignKind" NOT NULL DEFAULT 'CAMPAIGN',
ADD COLUMN     "seats" INTEGER,
ADD COLUMN     "signupClosesAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "OneShotWaitlist" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OneShotWaitlist_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OneShotWaitlist_campaignId_position_idx" ON "OneShotWaitlist"("campaignId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "OneShotWaitlist_campaignId_userId_key" ON "OneShotWaitlist"("campaignId", "userId");

-- AddForeignKey
ALTER TABLE "OneShotWaitlist" ADD CONSTRAINT "OneShotWaitlist_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OneShotWaitlist" ADD CONSTRAINT "OneShotWaitlist_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

