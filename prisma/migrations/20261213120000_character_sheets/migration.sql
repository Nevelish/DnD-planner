-- Character sheets can come from D&D Beyond or Pathbuilder: the D&D Beyond
-- columns become general "sheet" ones, keeping every existing link.
ALTER TYPE "DndBeyondSyncStatus" RENAME TO "SheetSyncStatus";

CREATE TYPE "CharacterSheetSource" AS ENUM ('DNDBEYOND', 'PATHBUILDER');

ALTER TABLE "Character" RENAME COLUMN "dndBeyondUrl" TO "sheetUrl";
ALTER TABLE "Character" RENAME COLUMN "dndBeyondCharacterId" TO "sheetId";
ALTER TABLE "Character" RENAME COLUMN "dndBeyondSyncStatus" TO "sheetSyncStatus";
ALTER TABLE "Character" RENAME COLUMN "dndBeyondLastSyncedAt" TO "sheetLastSyncedAt";
ALTER TABLE "Character" RENAME COLUMN "dndBeyondSnapshot" TO "sheetSnapshot";
ALTER TABLE "Character" ADD COLUMN "sheetSource" "CharacterSheetSource";
UPDATE "Character" SET "sheetSource" = 'DNDBEYOND' WHERE "sheetUrl" IS NOT NULL;

-- Pathfinder's heritage and background.
ALTER TABLE "Character" ADD COLUMN "heritage" TEXT;
ALTER TABLE "Character" ADD COLUMN "background" TEXT;
