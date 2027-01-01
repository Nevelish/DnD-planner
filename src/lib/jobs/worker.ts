import "server-only";

import { CHECK_INTERVAL_MS, enqueue, jobQueue, type JobName } from "@/lib/jobs/queue";
import { HANDLERS } from "@/lib/jobs/handlers";
import { runAsJob } from "@/lib/jobs/retry";
import { cronEvery } from "@/lib/jobs/every";
import { discordBotConfig } from "@/features/discord/api";

const ON_A_TIMER: JobName[] = ["reminders.check", "backups.check", "trash.purge"];

const store = globalThis as typeof globalThis & { __jobWorkers?: Promise<void> };

/** Starts working through the queue, and the timers, for as long as the
 * server runs. Called once when the server starts (instrumentation.ts). */
export function startJobs() {
  store.__jobWorkers ??= start().catch((e) => {
    // Most likely the database isn't up yet: try again in a little while.
    console.error("[jobs] couldn't start the job queue, trying again in 30 s:", e instanceof Error ? e.message : e);
    store.__jobWorkers = undefined;
    setTimeout(() => void startJobs(), 30_000);
  });
  return store.__jobWorkers;
}

async function start() {
  const boss = await jobQueue();
  for (const name of Object.keys(HANDLERS) as JobName[]) {
    const handler = HANDLERS[name] as (data: unknown) => Promise<unknown>;
    await boss.work(name, { localConcurrency: name === "push.device" ? 4 : 1 }, async ([job]) => {
      await runAsJob(name, () => handler(job.data));
    });
  }

  const { cron, precision } = cronEvery(CHECK_INTERVAL_MS);
  for (const name of ON_A_TIMER) await boss.schedule(name, cron, null, { precision });

  // Discord forgets nothing between restarts, but a new version may have
  // new or changed commands, so they're sent on every start.
  if (discordBotConfig()) await enqueue("discord.register-commands", {}, { key: "commands" });
}
