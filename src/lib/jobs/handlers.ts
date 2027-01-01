import "server-only";

import type { JobData, JobName } from "@/lib/jobs/queue";
import { postViaBot } from "@/features/notifications/notifications";
import { postToDiscordWebhook } from "@/features/discord/webhook";
import { postSessionMessage, refreshSessionMessages } from "@/features/discord/sessionPosts";
import { postPollMessage, refreshPollMessages } from "@/features/discord/pollPosts";
import { refreshOneShotPost } from "@/features/one-shots/oneShots";
import { giveCampaignRole, takeCampaignRoles } from "@/features/discord/roles";
import { registerDiscordCommands } from "@/features/discord/api";
import { pushToDevice, pushToRecipients } from "@/features/notifications/push";
import { sendDueReminders } from "@/features/sessions/reminders";
import { checkBackups } from "@/features/admin/backups";
import { purgeOldTrash } from "@/features/notebooks/trash";

/** What each job does. A job that throws is tried again later, as its
 * rules in queue.ts allow. */
export const HANDLERS: { [N in JobName]: (data: JobData[N]) => Promise<unknown> } = {
  "discord.notify": postViaBot,
  "discord.webhook": ({ url, event }) => postToDiscordWebhook(url, event),
  "discord.post-session": postSessionMessage,
  "discord.post-poll": postPollMessage,
  "discord.refresh-session": ({ sessionId }) => refreshSessionMessages(sessionId),
  "discord.refresh-poll": ({ pollId }) => refreshPollMessages(pollId),
  "discord.refresh-one-shot": ({ campaignId }) => refreshOneShotPost(campaignId),
  "discord.give-role": ({ campaignId, discordUserId }) => giveCampaignRole(campaignId, discordUserId),
  "discord.take-roles": ({ userId, campaignIds, discordId }) => takeCampaignRoles(userId, campaignIds, discordId),
  "discord.register-commands": () => registerDiscordCommands(),
  "push.notify": ({ userIds, type, payload }) => pushToRecipients(userIds, type, payload),
  "push.device": ({ subscriptionId, payload }) => pushToDevice(subscriptionId, payload),
  "reminders.check": () => sendDueReminders(),
  "backups.check": () => checkBackups(),
  "trash.purge": () => purgeOldTrash(),
};
