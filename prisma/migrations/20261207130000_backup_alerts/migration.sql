-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'BACKUP_ALERT';

-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN     "backupAlert" TEXT;
