-- CreateEnum
CREATE TYPE "DmRequestKind" AS ENUM ('DOWNTIME', 'QUESTION');

-- CreateEnum
CREATE TYPE "DmRequestStatus" AS ENUM ('OPEN', 'NEXT_SESSION', 'RESOLVED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'DM_REQUEST_SENT';
ALTER TYPE "NotificationType" ADD VALUE 'DM_REQUEST_ANSWERED';

-- CreateTable
CREATE TABLE "DmRequest" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "kind" "DmRequestKind" NOT NULL,
    "body" TEXT NOT NULL,
    "status" "DmRequestStatus" NOT NULL DEFAULT 'OPEN',
    "answer" TEXT,
    "answeredAt" TIMESTAMP(3),
    "sessionProposalId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DmRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DmRequest_campaignId_status_idx" ON "DmRequest"("campaignId", "status");

-- CreateIndex
CREATE INDEX "DmRequest_sessionProposalId_idx" ON "DmRequest"("sessionProposalId");

-- AddForeignKey
ALTER TABLE "DmRequest" ADD CONSTRAINT "DmRequest_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmRequest" ADD CONSTRAINT "DmRequest_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmRequest" ADD CONSTRAINT "DmRequest_sessionProposalId_fkey" FOREIGN KEY ("sessionProposalId") REFERENCES "SessionProposal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

