-- CreateEnum
CREATE TYPE "TrashItemType" AS ENUM ('PAGE', 'PICTURE');

-- CreateTable
CREATE TABLE "NotebookTrash" (
    "id" TEXT NOT NULL,
    "type" "TrashItemType" NOT NULL,
    "campaignId" TEXT NOT NULL,
    "kind" "NotebookKind" NOT NULL,
    "ownerId" TEXT,
    "createdById" TEXT,
    "deletedById" TEXT,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "size" INTEGER NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "content" TEXT NOT NULL DEFAULT '',
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "pageUpdatedAt" TIMESTAMP(3),
    "sessionProposalId" TEXT,
    "revealedFromId" TEXT,
    "revealedAt" TIMESTAMP(3),
    "revealedAsId" TEXT,
    "data" BYTEA,
    "width" INTEGER,
    "height" INTEGER,

    CONSTRAINT "NotebookTrash_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NotebookTrash_campaignId_kind_ownerId_idx" ON "NotebookTrash"("campaignId", "kind", "ownerId");

-- CreateIndex
CREATE INDEX "NotebookTrash_deletedAt_idx" ON "NotebookTrash"("deletedAt");

-- AddForeignKey
ALTER TABLE "NotebookTrash" ADD CONSTRAINT "NotebookTrash_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotebookTrash" ADD CONSTRAINT "NotebookTrash_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotebookTrash" ADD CONSTRAINT "NotebookTrash_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotebookTrash" ADD CONSTRAINT "NotebookTrash_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

