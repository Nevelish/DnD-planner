import "server-only";

import { prisma } from "@/lib/prisma";
import { discordApi, discordBotConfig } from "@/features/discord/api";

// Giving the campaign's Discord role (/planner role) to players who join
// from Discord, and taking it back when they leave. Needs the bot to have
// Manage Roles, with its own role above that one in the server's list.
// Best-effort: if Discord says no, joining and leaving still work.

type RoleCampaign = {
  id: string;
  discordAssignRole: boolean;
  discordRoleId: string | null;
  discordGuildId: string | null;
  discordChannelId: string | null;
};

const roleCampaignSelect = {
  id: true,
  discordAssignRole: true,
  discordRoleId: true,
  discordGuildId: true,
  discordChannelId: true,
} as const;

/** The server the campaign's role is in: remembered from /planner connect or
 * /planner role, or else looked up from its channel. */
async function guildOf(campaign: RoleCampaign) {
  if (campaign.discordGuildId) return campaign.discordGuildId;
  if (!campaign.discordChannelId) return null;
  const channel = await discordApi<{ guild_id?: string }>("GET", `/channels/${campaign.discordChannelId}`);
  if (!channel?.guild_id) return null;
  await prisma.campaign.update({ where: { id: campaign.id }, data: { discordGuildId: channel.guild_id } });
  return channel.guild_id;
}

/** Gives a player who just joined from Discord the campaign's role, if the
 * DM turned that on. */
export async function giveCampaignRole(campaignId: string, discordUserId: string) {
  if (!discordBotConfig()) return;
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId }, select: roleCampaignSelect });
  if (!campaign?.discordAssignRole || !campaign.discordRoleId) return;
  const guild = await guildOf(campaign);
  if (!guild) return;
  await discordApi("PUT", `/guilds/${guild}/members/${discordUserId}/roles/${campaign.discordRoleId}`);
}

/** Someone's linked Discord account (from signing in with Discord, or made
 * by the bot). Never a typed-in id: anyone could type anyone's. */
export async function linkedDiscordIdOf(userId: string) {
  const account = await prisma.account.findFirst({
    where: { userId, provider: "discord" },
    select: { providerAccountId: true },
  });
  return account?.providerAccountId ?? null;
}

/**
 * Takes the campaigns' roles back from someone who just left them (or was
 * removed, or deleted). `discordId` is their linked Discord account, looked
 * up beforehand when the account is about to be deleted. A role they still
 * have through another campaign they're in is left alone.
 */
export async function takeCampaignRoles(userId: string, campaignIds: string[], discordId?: string | null) {
  if (!discordBotConfig() || campaignIds.length === 0) return;
  const discordUserId = discordId === undefined ? await linkedDiscordIdOf(userId) : discordId;
  if (!discordUserId) return;

  const campaigns = await prisma.campaign.findMany({
    where: { id: { in: campaignIds }, discordAssignRole: true, discordRoleId: { not: null } },
    select: roleCampaignSelect,
  });
  for (const campaign of campaigns) {
    const stillHasIt = await prisma.campaignMember.count({
      where: {
        userId,
        campaign: { discordRoleId: campaign.discordRoleId, discordAssignRole: true, id: { not: campaign.id } },
      },
    });
    if (stillHasIt > 0) continue;
    const guild = await guildOf(campaign);
    if (!guild) continue;
    await discordApi("DELETE", `/guilds/${guild}/members/${discordUserId}/roles/${campaign.discordRoleId}`);
  }
}
