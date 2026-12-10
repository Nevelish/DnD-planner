-- Pathfinder XP: each character's XP towards the next level, and the GM's awards.
-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'XP_AWARDED';

-- AlterTable
ALTER TABLE "Character" ADD COLUMN     "xp" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "XpAward" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "reason" TEXT,
    "sessionProposalId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "XpAward_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "XpAwardCharacter" (
    "xpAwardId" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,

    CONSTRAINT "XpAwardCharacter_pkey" PRIMARY KEY ("xpAwardId","characterId")
);

-- CreateIndex
CREATE INDEX "XpAward_campaignId_createdAt_idx" ON "XpAward"("campaignId", "createdAt");

-- CreateIndex
CREATE INDEX "XpAwardCharacter_characterId_idx" ON "XpAwardCharacter"("characterId");

-- AddForeignKey
ALTER TABLE "XpAward" ADD CONSTRAINT "XpAward_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "XpAward" ADD CONSTRAINT "XpAward_sessionProposalId_fkey" FOREIGN KEY ("sessionProposalId") REFERENCES "SessionProposal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "XpAwardCharacter" ADD CONSTRAINT "XpAwardCharacter_xpAwardId_fkey" FOREIGN KEY ("xpAwardId") REFERENCES "XpAward"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "XpAwardCharacter" ADD CONSTRAINT "XpAwardCharacter_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

