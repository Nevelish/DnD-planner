import os from "node:os";
import path from "node:path";

/** The backups folder of the app under test (BACKUP_DIR). It only exists
 * while e2e/backups.spec.ts runs, so the app makes no backups otherwise. */
export const E2E_BACKUP_DIR = path.join(os.tmpdir(), "dnd-planner-e2e-backups");
/** While this file exists, the app's pg_dump fails (e2e/fake-pg-bin). */
export const E2E_PG_DUMP_FAIL = path.join(os.tmpdir(), "dnd-planner-e2e-pg-dump-fail");
