export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Background work: Discord posts, push notifications, reminders,
    // backups and the Trash clean-up (src/lib/jobs).
    const { startJobs } = await import("@/lib/jobs/worker");
    void startJobs();
  }
}
