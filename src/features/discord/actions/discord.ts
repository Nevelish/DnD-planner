"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getCurrentUserId, requireDM } from "@/lib/permissions";
import { addPlayerToCampaign } from "@/features/campaigns/membership";
import { recordRsvp, rsvpNeedsReason } from "@/features/sessions/rsvp";
import { readJoinToken } from "@/features/discord/joinLink";
import { linkedDiscordId } from "@/features/discord/accounts";
import { giveCampaignRole } from "@/features/discord/roles";
import { refreshSessionMessages } from "@/features/discord/sessionPosts";
import { normalizeFoundryUrl } from "@/features/campaigns/foundry";
import { UserError } from "@/lib/userError";

/**
 * Finishes what someone started by clicking a button in Discord before they
 * were in the campaign: joins them up as a player and saves their RSVP (or,
 * from a poll, sends them to vote). Only for the Discord account that clicked.
 */
export async function joinFromDiscord(token: string) {
  const userId = await getCurrentUserId();
  if (!userId) throw new UserError("Sign in first.");
  const data = readJoinToken(token);
  if (!data) throw new UserError("This link has expired. Click the button in Discord again for a new one.");
  if ((await linkedDiscordId(userId)) !== data.discordId) {
    throw new UserError("You're signed in with a different Discord account than the one that clicked the button.");
  }

  const membership = await addPlayerToCampaign(data.campaignId, userId);
  if (membership.role === "PLAYER") void giveCampaignRole(data.campaignId, data.discordId);
  revalidatePath(`/campaigns/${data.campaignId}`);
  // From a poll's Vote button: they vote on the poll's page.
  if (data.pollId !== undefined) {
    return { url: `/campaigns/${data.campaignId}/polls/${data.pollId}`, saved: false };
  }

  const url = `/campaigns/${data.campaignId}/sessions/${data.sessionId}`;
  if (membership.role === "DM") return { url, saved: false };
  // Backing out of a Yes needs a reason, which the session page asks for.
  if (await rsvpNeedsReason(data.sessionId, membership.id, data.status)) return { url, saved: false };

  await recordRsvp({ campaignId: data.campaignId, proposalId: data.sessionId, membership, status: data.status });
  revalidatePath(url);
  return { url, saved: true };
}

/** Stops the bot posting in the campaign's channel. Posts go back to the
 * webhook, if there is one. */
export async function disconnectDiscordChannel(campaignId: string) {
  await requireDM(campaignId);
  await prisma.campaign.update({ where: { id: campaignId }, data: { discordChannelId: null } });
  revalidatePath(`/campaigns/${campaignId}/settings`);
}

/** Whether an RSVP click from someone without an account creates one. */
export async function setDiscordAutoJoin(campaignId: string, enabled: boolean) {
  await requireDM(campaignId);
  await prisma.campaign.update({ where: { id: campaignId }, data: { discordAutoJoin: enabled } });
  revalidatePath(`/campaigns/${campaignId}/settings`);
}

/** The Discord role to @mention for announcements to the whole group, by
 * its id (Developer Mode → right-click the role → Copy Role ID), or null to
 * mention each player again. Picking it with /planner role also saves its name. */
export async function setDiscordRole(campaignId: string, roleId: string | null) {
  await requireDM(campaignId);
  const id = roleId?.trim().replace(/^<@&(\d+)>$/, "$1") || null;
  if (id !== null && !/^\d{15,25}$/.test(id)) {
    throw new UserError("That doesn't look like a role ID. It's a long number, like 123456789012345678.");
  }
  const current = await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { discordRoleId: true } });
  await prisma.campaign.update({
    where: { id: campaignId },
    // Keep the name /planner role saved if it's the same role.
    data: id === current.discordRoleId ? {} : { discordRoleId: id, discordRoleName: null },
  });
  revalidatePath(`/campaigns/${campaignId}/settings`);
}

/** Whether the bot gives the campaign's role to players who join from
 * Discord, and takes it back when they leave or are removed. */
export async function setDiscordAssignRole(campaignId: string, enabled: boolean) {
  await requireDM(campaignId);
  await prisma.campaign.update({ where: { id: campaignId }, data: { discordAssignRole: enabled } });
  revalidatePath(`/campaigns/${campaignId}/settings`);
}

/** The campaign's Foundry VTT address, or null to remove it. The bot's
 * posts about upcoming sessions get (or lose) their "Join on Foundry" button. */
export async function setFoundryUrl(campaignId: string, input: string | null) {
  await requireDM(campaignId);
  const text = (input ?? "").trim();
  const foundryUrl = text ? normalizeFoundryUrl(text) : null;
  if (text && (!foundryUrl || foundryUrl.length > 300)) {
    throw new UserError("That doesn't look like a web address. Use the one players open Foundry with, like https://foundry.example.com.");
  }
  await prisma.campaign.update({ where: { id: campaignId }, data: { foundryUrl } });

  const posted = await prisma.sessionProposal.findMany({
    where: { campaignId, status: { in: ["PROPOSED", "CONFIRMED"] }, startsAt: { gt: new Date() }, discordMessages: { some: {} } },
    select: { id: true },
  });
  void Promise.all(posted.map((s) => refreshSessionMessages(s.id))).catch(() => {});
  revalidatePath(`/campaigns/${campaignId}`, "layout");
}
