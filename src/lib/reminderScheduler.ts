import { sendDueReminders } from "@/features/sessions/reminders";
import { checkBackups } from "@/features/admin/backups";
import { purgeOldTrash } from "@/features/notebooks/trash";

// Every five minutes; the end-to-end tests set a shorter interval so they
// don't have to wait for a reminder.
const CHECK_INTERVAL_MS = Number(process.env.REMINDER_CHECK_INTERVAL_MS) || 5 * 60_000;
const FIRST_CHECK_DELAY_MS = Math.min(15_000, CHECK_INTERVAL_MS);

const scheduler = globalThis as typeof globalThis & {
  __sessionReminderTimer?: ReturnType<typeof setInterval>;
};

/** Checks for due session reminders every few minutes for as long as the
 * server runs. The app is self-hosted as one long-running process, so this
 * stands in for a cron job without needing one configured. */
export function startReminderScheduler() {
  if (scheduler.__sessionReminderTimer) return;

  const check = () => {
    void sendDueReminders().catch((err) => console.error("[reminders] check failed:", err));
    // Also: tell the admins if the nightly backups have failed or stopped.
    void checkBackups().catch((err) => console.error("[backups] check failed:", err));
    // And: delete for good what has been in a notebook's Trash for 30 days.
    void purgeOldTrash().catch((err) => console.error("[trash] clean-up failed:", err));
  };

  scheduler.__sessionReminderTimer = setInterval(check, CHECK_INTERVAL_MS);
  setTimeout(check, FIRST_CHECK_DELAY_MS);
}
