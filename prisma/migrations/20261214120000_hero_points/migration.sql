-- Pathfinder Hero Points (0-3) per character.
ALTER TABLE "Character" ADD COLUMN "heroPoints" INTEGER NOT NULL DEFAULT 0;
