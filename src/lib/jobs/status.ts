import "server-only";

import { prisma } from "@/lib/prisma";
import { QUEUES, jobQueue, type JobName } from "@/lib/jobs/queue";

/** Each job, as Admin → Jobs names it. */
export const JOB_LABELS: Record<JobName, string> = {
  "discord.notify": "Discord post",
  "discord.webhook": "Discord post (webhook)",
  "discord.post-session": "Discord post about a session",
  "discord.post-poll": "Discord post about a poll",
  "discord.refresh-session": "Update a session's Discord post",
  "discord.refresh-poll": "Update a poll's Discord post",
  "discord.refresh-one-shot": "Update a one-shot's Discord post",
  "discord.give-role": "Give a Discord role",
  "discord.take-roles": "Take back Discord roles",
  "discord.register-commands": "Tell Discord about the bot's commands",
  "push.notify": "Phone notification",
  "push.device": "Phone notification to one device",
  "reminders.check": "Session reminder check",
  "backups.check": "Backup check",
  "trash.purge": "Trash clean-up",
};

const isJobName = (name: string): name is JobName => name in QUEUES;

export type JobCounts = { name: JobName; label: string; ready: number; later: number; running: number };
export type FailedJob = { id: string; name: JobName; label: string; at: Date; attempts: number; error: string };

/** What's waiting in the queue, and the jobs that gave up (kept for a
 * week), read live from pg-boss's job table. */
export async function jobStatus(): Promise<{ busy: JobCounts[]; failed: FailedJob[] }> {
  await jobQueue(); // makes sure its tables are there
  const [counts, failedRows] = await Promise.all([
    prisma.$queryRaw<{ name: string; ready: number; later: number; running: number }[]>`
      SELECT name,
             count(*) FILTER (WHERE state IN ('created', 'retry') AND start_after <= now())::int AS ready,
             count(*) FILTER (WHERE state IN ('created', 'retry') AND start_after > now())::int AS later,
             count(*) FILTER (WHERE state = 'active')::int AS running
      FROM pgboss.job WHERE state IN ('created', 'retry', 'active')
      GROUP BY name ORDER BY name`,
    prisma.$queryRaw<{ id: string; name: string; at: Date; retries: number; output: unknown }[]>`
      SELECT id::text, name, coalesce(completed_on, created_on) AS at, retry_count AS retries, output
      FROM pgboss.job WHERE state = 'failed'
      ORDER BY at DESC LIMIT 20`,
  ]);
  return {
    busy: counts
      .filter((q) => isJobName(q.name))
      .map((q) => ({ ...q, name: q.name as JobName, label: JOB_LABELS[q.name as JobName] })),
    failed: failedRows
      .filter((job) => isJobName(job.name))
      .map((job) => ({
        id: job.id,
        name: job.name as JobName,
        label: JOB_LABELS[job.name as JobName],
        at: job.at,
        attempts: job.retries + 1,
        error: errorOf(job.output),
      })),
  };
}

/** The message a failed job ended with. */
function errorOf(output: unknown) {
  const message = (output as { message?: unknown } | null)?.message;
  return typeof message === "string" ? message : "";
}

/** Puts a job that gave up back in the queue, to be tried again now. */
export async function retryFailedJob(name: string, id: string) {
  if (!isJobName(name)) return false;
  const boss = await jobQueue();
  await boss.retry(name, id);
  return true;
}
