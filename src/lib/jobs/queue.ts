import "server-only";

import { PgBoss, type Queue } from "pg-boss";

import type { NotificationType } from "@prisma/client";
import type { DiscordEmbed } from "@/features/discord/sessionPosts";
import type { DiscordWebhookEvent } from "@/features/discord/webhook";
import type { PushPayload } from "@/features/notifications/push";

/**
 * The background job queue: work that talks to other services (Discord,
 * push services) or runs on a timer. Jobs are stored in Postgres, in the
 * "pgboss" schema beside the app's tables, by pg-boss. A job that fails
 * because a service was down or busy is tried again later; one that can
 * never work (a deleted message) isn't. Admin → Jobs shows what's waiting
 * and what gave up.
 *
 * Features call enqueue(); the work itself is in handlers.ts, and worker.ts
 * starts it all when the server starts.
 */

type Mentions = { content?: string; mentionDiscordIds?: string[]; mentionRoleIds?: string[] };

/** Every job, with the data it carries. */
export type JobData = {
  /** A notification, posted to the campaign's channel by the bot. */
  "discord.notify": Required<Omit<Mentions, "content">> & {
    content?: string;
    type: NotificationType;
    channelId: string;
    sessionId: string | null;
    pollId: string | null;
    embed: DiscordEmbed;
  };
  /** A notification, posted through the campaign's webhook. */
  "discord.webhook": { url: string; event: DiscordWebhookEvent };
  /** A session's card with RSVP buttons, posted to a channel. */
  "discord.post-session": Mentions & { channelId: string; sessionId: string; embed: DiscordEmbed };
  /** A poll's card with its Vote button, posted to a channel. */
  "discord.post-poll": Mentions & { channelId: string; pollId: string; embed: DiscordEmbed };
  /** Bring the bot's posts about a session, poll or one-shot up to date. */
  "discord.refresh-session": { sessionId: string };
  "discord.refresh-poll": { pollId: string };
  "discord.refresh-one-shot": { campaignId: string };
  /** Give a player the campaign's Discord role, or take a person's away. */
  "discord.give-role": { campaignId: string; discordUserId: string };
  "discord.take-roles": { userId: string; campaignIds: string[]; discordId?: string | null };
  /** Tell Discord about the bot's slash commands. */
  "discord.register-commands": Record<string, never>;
  /** A phone/browser notification for these people, if they want this type… */
  "push.notify": { userIds: string[]; type: NotificationType; payload: PushPayload };
  /** …sent to each of their devices separately, so one slow device can't hold up or repeat the others. */
  "push.device": { subscriptionId: string; payload: PushPayload };
  /** On a timer: session reminders, the backup check, the Trash clean-up. */
  "reminders.check": Record<string, never>;
  "backups.check": Record<string, never>;
  "trash.purge": Record<string, never>;
};
export type JobName = keyof JobData;

const MINUTE = 60;

/** How often the reminder check, the backup check and the Trash clean-up
 * run: every five minutes. The end-to-end tests set a shorter interval so
 * they don't have to wait. */
export const CHECK_INTERVAL_MS = Number(process.env.REMINDER_CHECK_INTERVAL_MS) || 5 * 60_000;

// Another service being down: try again after about 10 s, 20 s, 40 s… up to
// 10 minutes apart, for about an hour in all, then give up. (The end-to-end
// tests start at 1 s.)
const FIRST_RETRY_SECONDS = Number(process.env.JOB_RETRY_DELAY_SECONDS) || 10;
const RETRY_FOR_AN_HOUR = {
  retryLimit: 9,
  retryDelay: FIRST_RETRY_SECONDS,
  retryBackoff: true,
  retryDelayMax: 10 * MINUTE,
} as const;
// Bringing a post up to date: one waiting at a time per post is enough, since
// it reads the latest answers when it runs.
const ONE_WAITING_PER_KEY = { policy: "stately" } as const;
// On a timer: no retries (the next run comes soon anyway), and never two at once.
const ON_A_TIMER = { policy: "stately", retryLimit: 0 } as const;

/** Each job's retry rules. */
export const QUEUES: Record<JobName, Omit<Queue, "name">> = {
  "discord.notify": RETRY_FOR_AN_HOUR,
  "discord.webhook": RETRY_FOR_AN_HOUR,
  "discord.post-session": RETRY_FOR_AN_HOUR,
  "discord.post-poll": RETRY_FOR_AN_HOUR,
  "discord.refresh-session": { ...RETRY_FOR_AN_HOUR, ...ONE_WAITING_PER_KEY },
  "discord.refresh-poll": { ...RETRY_FOR_AN_HOUR, ...ONE_WAITING_PER_KEY },
  "discord.refresh-one-shot": { ...RETRY_FOR_AN_HOUR, ...ONE_WAITING_PER_KEY },
  "discord.give-role": RETRY_FOR_AN_HOUR,
  "discord.take-roles": RETRY_FOR_AN_HOUR,
  "discord.register-commands": { ...RETRY_FOR_AN_HOUR, ...ONE_WAITING_PER_KEY },
  "push.notify": { retryLimit: 3, retryDelay: FIRST_RETRY_SECONDS, retryBackoff: true },
  "push.device": { ...RETRY_FOR_AN_HOUR, expireInSeconds: 2 * MINUTE },
  "reminders.check": ON_A_TIMER,
  "backups.check": { ...ON_A_TIMER, expireInSeconds: 60 * MINUTE }, // a backup can take a while
  "trash.purge": ON_A_TIMER,
};

// Queue settings pg-boss only takes when the queue is first made.
const FIXED_AT_CREATION = ["policy", "retryDelayMax", "partition", "deadLetter", "heartbeatSeconds"];

const store = globalThis as typeof globalThis & { __jobQueue?: Promise<PgBoss> };

/** The queue, started on first use (once per server, even across dev reloads). */
export function jobQueue(): Promise<PgBoss> {
  store.__jobQueue ??= startQueue().catch((e) => {
    store.__jobQueue = undefined; // try again next time
    throw e;
  });
  return store.__jobQueue;
}

async function startQueue() {
  const boss = new PgBoss({
    connectionString: process.env.DATABASE_URL,
    schema: "pgboss",
    max: 4,
    // Workers wake the moment a job is added, instead of on their next poll.
    useListenNotify: true,
    // How often the timers are looked at (and a new one first noticed): at
    // least as often as they run, and at most every 30 s.
    cronMonitorIntervalSeconds: Math.min(30, Math.max(1, Math.round(CHECK_INTERVAL_MS / 1000))),
  });
  boss.on("error", (e) => console.error("[jobs]", e));
  await boss.start();
  for (const [name, settings] of Object.entries(QUEUES)) {
    const full = { notify: true, expireInSeconds: 2 * MINUTE, ...settings };
    await boss.createQueue(name, full); // does nothing if it's there already…
    // …so bring its rules up to date (all but these can change afterwards).
    const changeable = Object.fromEntries(Object.entries(full).filter(([key]) => !FIXED_AT_CREATION.includes(key)));
    await boss.updateQueue(name, changeable);
  }
  return boss;
}

/**
 * Adds a job. `key` makes jobs with the same key share a slot where the job
 * allows only one waiting (e.g. one refresh per session). Never throws: if
 * the job can't be stored, it's logged and the action that asked carries on.
 */
export async function enqueue<N extends JobName>(
  name: N,
  data: JobData[N],
  options: { key?: string } = {},
): Promise<void> {
  try {
    const boss = await jobQueue();
    await boss.send(name, data, { singletonKey: options.key });
  } catch (e) {
    console.error(`[jobs] couldn't add ${name}:`, e instanceof Error ? e.message : e);
  }
}
