-- Character pictures players upload (Pathfinder has no synced portrait).
-- AlterTable
ALTER TABLE "Character" ADD COLUMN     "portraitUpdatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "CharacterPortrait" (
    "characterId" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CharacterPortrait_pkey" PRIMARY KEY ("characterId")
);

-- AddForeignKey
ALTER TABLE "CharacterPortrait" ADD CONSTRAINT "CharacterPortrait_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

