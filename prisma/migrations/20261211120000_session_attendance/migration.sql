-- AlterTable
ALTER TABLE "SessionProposal" ADD COLUMN     "attendanceTakenAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SessionAttendance" (
    "sessionProposalId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,

    CONSTRAINT "SessionAttendance_pkey" PRIMARY KEY ("sessionProposalId","memberId")
);

-- CreateIndex
CREATE INDEX "SessionAttendance_memberId_idx" ON "SessionAttendance"("memberId");

-- AddForeignKey
ALTER TABLE "SessionAttendance" ADD CONSTRAINT "SessionAttendance_sessionProposalId_fkey" FOREIGN KEY ("sessionProposalId") REFERENCES "SessionProposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionAttendance" ADD CONSTRAINT "SessionAttendance_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "CampaignMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

