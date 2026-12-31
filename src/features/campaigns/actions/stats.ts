"use server";

import { requireDM } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { discordBotConfig } from "@/features/discord/api";
import { postChannelMessage } from "@/features/discord/sessionPosts";
import { getRequestOrigin } from "@/lib/requestOrigin";
import { getServerTimeZone } from "@/lib/timezone";
import { formatHours, yearInReview } from "@/features/campaigns/stats";
import { UserError } from "@/lib/userError";

const list = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** The DM posts a year in review to the campaign's Discord channel. */
export async function postYearInReview(campaignId: string, year: number) {
  await requireDM(campaignId);
  const campaign = await prisma.campaign.findUniqueOrThrow({
    where: { id: campaignId },
    select: { name: true, discordChannelId: true },
  });
  if (!campaign.discordChannelId || !discordBotConfig()) {
    throw new UserError("The Discord bot doesn't post for this campaign. Connect it with /planner connect first.");
  }
  if (!Number.isInteger(year)) throw new UserError("Pick a year.");
  const review = await yearInReview(campaignId, year, getServerTimeZone());
  if (review.sessions === 0) throw new UserError(`No sessions were played in ${year}.`);

  const lines = [`**${review.sessions}** ${review.sessions === 1 ? "session" : "sessions"}, **${formatHours(review.minutes)}** at the table.`];
  if (review.longest && review.sessions > 1) {
    lines.push(`Longest session: ${review.longest.title ? `**${review.longest.title}**, ` : ""}${formatHours(review.longest.minutes)}.`);
  }
  if (review.busiestMonth) lines.push(`Busiest month: ${review.busiestMonth.month} (${review.busiestMonth.sessions} sessions).`);
  if (review.mostSessions) {
    lines.push(`Most sessions: ${list(review.mostSessions.names)} (${review.mostSessions.sessions}).`);
  }
  if (review.everySession.length) lines.push(`Never missed one: ${list(review.everySession)}.`);
  if (review.newPlayers.length) lines.push(`New to the table: ${list(review.newPlayers)}.`);
  if (review.recaps) {
    lines.push(
      `Recaps written: ${review.recaps}` +
        (review.topRecapWriter ? `, most by ${review.topRecapWriter.name} (${review.topRecapWriter.recaps}).` : "."),
    );
  }
  if (review.story) lines.push(`In the story: from *${review.story.from}* to *${review.story.to}*.`);

  const message = await postChannelMessage({
    channelId: campaign.discordChannelId,
    embed: {
      title: `${campaign.name}: ${year} in review`,
      description: lines.join("\n"),
      url: `${await getRequestOrigin()}/campaigns/${campaignId}/stats?year=${year}`,
      color: 0xb87e40,
      footer: { text: campaign.name },
    },
  });
  if (!message?.id) throw new UserError("Discord didn't take the post. Check the bot can still post in the channel.");
}
