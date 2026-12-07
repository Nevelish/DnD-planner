-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN     "backupKeep" INTEGER NOT NULL DEFAULT 14,
ADD COLUMN     "backupLastError" TEXT,
ADD COLUMN     "backupLastRunAt" TIMESTAMP(3),
ADD COLUMN     "backupTime" TEXT NOT NULL DEFAULT '04:00';
