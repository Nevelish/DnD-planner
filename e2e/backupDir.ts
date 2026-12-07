import os from "node:os";
import path from "node:path";

/** The backups folder the app under test looks at (BACKUP_DIR). It only
 * exists while e2e/backup-status.spec.ts runs, so no other spec gets alerts. */
export const E2E_BACKUP_DIR = path.join(os.tmpdir(), "dnd-planner-e2e-backups");
