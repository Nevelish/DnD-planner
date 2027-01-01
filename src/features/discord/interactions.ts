import "server-only";
import { Prisma, type NotificationType } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { getRequestOrigin } from "@/lib/requestOrigin";
import { addPlayerToCampaign, isRemovedFromCampaign } from "@/features/campaigns/membership";
import { recordRsvp, rsvpNeedsReason, type RsvpAnswer } from "@/features/sessions/rsvp";
import { UserError } from "@/lib/userError";
import { createJoinToken, type JoinTarget } from "@/features/discord/joinLink";
import { pollMessage, pollVoteButtonId, pollVotePanel, usualPollTime } from "@/features/discord/pollPosts";
import { rsvpButtonId, sessionMessage } from "@/features/discord/sessionPosts";
import { groupDay, groupToday, loadCampaignAway } from "@/features/calendar/away";
import { awayOn, formatDayRange } from "@/features/calendar/awayDays";
import { createAwayPeriod, deleteAwayPeriods, upcomingAwayOf } from "@/features/calendar/awayPeriods";
import { addPollDate } from "@/features/polls/options";
import { readDateAndTime, readDay } from "@/lib/dateInput";
import { recapForDiscord } from "@/features/sessions/recap";
import { clashReason, sessionClashes } from "@/features/sessions/doubleBooking";
import { getServerTimeZone } from "@/lib/timezone";
import { saveVotesFromList } from "@/features/polls/votes";
import { giveUpSeat, leaveWaitlist, oneShotSession, signUp } from "@/features/one-shots/oneShots";
import { campaignTerms } from "@/features/campaigns/terms";
import { canVoteInPolls } from "@/lib/access";
import { enqueue } from "@/lib/jobs/queue";

// What Discord sends: https://discord.com/developers/docs/interactions/receiving-and-responding
type DiscordUser = { id: string; username: string; global_name?: string | null; avatar?: string | null };
type ModalRow = { component?: { custom_id?: string; value?: string }; components?: { custom_id?: string; value?: string }[] };
type CommandOption = { name: string; type?: number; value?: unknown; options?: CommandOption[] };
export type Interaction = {
  type: number;
  channel_id?: string;
  guild_id?: string;
  member?: { user: DiscordUser; nick?: string | null };
  user?: DiscordUser;
  data?: {
    name?: string;
    options?: CommandOption[];
    custom_id?: string;
    values?: string[]; // what was picked in a dropdown
    components?: ModalRow[];
    /** Details of roles (and users, channels) picked in command options. */
    resolved?: { roles?: Record<string, { id: string; name: string; mentionable?: boolean; managed?: boolean }> };
  };
};

const InteractionType = { PING: 1, COMMAND: 2, COMPONENT: 3, MODAL_SUBMIT: 5 } as const;
const Callback = { PONG: 1, MESSAGE: 4, UPDATE_MESSAGE: 7, MODAL: 9 } as const;
const EPHEMERAL = 1 << 6;

/** Events that stop being posted when a campaign connects the bot: the
 * session post shows answers itself, and the rest is chatter for a game
 * channel. Everyone still gets them in the app, and the DM can switch any
 * back on in the campaign's settings. */
const QUIET_WITH_BOT: NotificationType[] = ["RSVP_CHANGED", "MEMBER_JOINED", "MEMBER_LEFT", "RECURRING_DRAFT_READY"];

const LABEL: Record<RsvpAnswer, string> = { YES: "I'm in", MAYBE: "Maybe", NO: "Can't make it" };

/** A reply only the person who clicked can see. */
function privately(content: string, components?: unknown[]) {
  return {
    type: Callback.MESSAGE,
    data: { content, flags: EPHEMERAL, components, allowed_mentions: { parse: [] } },
  };
}

const linkButton = (label: string, url: string) => ({
  type: 1,
  components: [{ type: 2, style: 5, label, url }],
});

/** Discord renders <t:…> in each reader's own timezone and language. */
const when = (date: Date) => `<t:${Math.floor(date.getTime() / 1000)}:F>`;

/** The planner account linked to a Discord account (by "Sign in with
 * Discord", or created by the bot). Typed-in Discord ids on the account
 * page aren't enough: anyone could type anyone's id. */
async function plannerUserFor(discordId: string) {
  const account = await prisma.account.findUnique({
    where: { provider_providerAccountId: { provider: "discord", providerAccountId: discordId } },
    select: { user: { select: { id: true, disabled: true } } },
  });
  return account?.user ?? null;
}

/** For campaigns that allow it: an account made straight from Discord. If
 * they sign in with Discord later, they land in this same account. */
/** Their Discord profile picture, as Discord serves it, if they have one. */
function discordAvatarUrl(user: DiscordUser) {
  return user.avatar && /^(a_)?[0-9a-f]+$/.test(user.avatar)
    ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128`
    : null;
}

async function createUserFromDiscord(discordUser: DiscordUser, nick?: string | null) {
  try {
    return await prisma.user.create({
      data: {
        name: nick || discordUser.global_name || discordUser.username,
        image: discordAvatarUrl(discordUser),
        discordUserId: discordUser.id,
        accounts: { create: { type: "oauth", provider: "discord", providerAccountId: discordUser.id } },
      },
      select: { id: true, disabled: true },
    });
  } catch (e) {
    // Two clicks at once: the other one made it.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return (await plannerUserFor(discordUser.id))!;
    }
    throw e;
  }
}

export async function handleInteraction(interaction: Interaction): Promise<unknown> {
  try {
    if (interaction.type === InteractionType.PING) return { type: Callback.PONG };

    const customId = interaction.data?.custom_id ?? "";
    if (interaction.type === InteractionType.COMMAND) {
      const command = interaction.data?.name;
      if (command === "next") return await nextCommand(interaction);
      if (command === "poll") return await pollCommand(interaction);
      if (command === "recap") return await recapCommand(interaction);
      if (command === "away") {
        const sub = interaction.data?.options?.[0];
        if (sub?.name === "add") return await awayAddCommand(interaction, sub.options ?? []);
        if (sub?.name === "list") return await awayListCommand(interaction);
      }
      if (command === "planner") {
        const sub = interaction.data?.options?.[0]?.name;
        if (sub === "connect") return await connectCommand(interaction);
        if (sub === "nudge") return await nudgeCommand(interaction);
        if (sub === "role") return await roleCommand(interaction);
      }
    }
    if (interaction.type === InteractionType.COMPONENT) {
      const [kind, id, status] = customId.split(":");
      if (kind === "rsvp" && (status === "YES" || status === "MAYBE" || status === "NO")) {
        return await rsvpClick(interaction, id, status);
      }
      if (kind === "seat" && (status === "take" || status === "leave")) return await seatClick(interaction, id, status);
      if (kind === "connect") return await connectClick(interaction, id);
      if (kind === "pollvote") return await pollVoteClick(interaction, id);
      if (kind === "awayremove") return await awayRemoveChange(interaction);
      if (kind === "pollsuggest") return await pollSuggestClick(interaction, id);
      if (kind === "pollyes" || kind === "pollmaybe") {
        return await pollListChange(interaction, id, kind === "pollyes" ? "YES" : "MAYBE");
      }
    }
    if (interaction.type === InteractionType.MODAL_SUBMIT) {
      const [kind, id] = customId.split(":");
      if (kind === "reason") return await reasonSubmit(interaction, id);
      if (kind === "pollsuggestform") return await pollSuggestSubmit(interaction, id);
    }
    return privately("Sorry, I don't know what to do with that.");
  } catch (e) {
    if (e instanceof UserError) return privately(e.message);
    console.error("Discord interaction failed:", e);
    return privately("Something went wrong on the planner's side. Try again, or answer on the website.");
  }
}

function discordUserOf(interaction: Interaction): DiscordUser {
  const user = interaction.member?.user ?? interaction.user;
  if (!user) throw new UserError("Discord didn't say who you are.");
  return user;
}

// ---------- /planner connect ----------

async function dmCampaignsOf(discordId: string) {
  const user = await plannerUserFor(discordId);
  if (!user || user.disabled) return null;
  return prisma.campaignMember.findMany({
    // One-shots post where the DM picked when making them; they aren't connected by hand.
    where: { userId: user.id, role: "DM", campaign: { kind: "CAMPAIGN" } },
    select: { campaign: { select: { id: true, name: true, discordChannelId: true, discordWebhookEvents: true } } },
    orderBy: { joinedAt: "asc" },
    take: 25,
  });
}

async function connectCommand(interaction: Interaction) {
  if (!interaction.guild_id || !interaction.channel_id) {
    return privately("Run this in the server channel you want the sessions posted in.");
  }
  const memberships = await dmCampaignsOf(discordUserOf(interaction).id);
  if (memberships === null) {
    return privately(
      "I don't know who you are on the planner yet. Open your Account page there and click **Connect Discord** " +
        "(you can keep signing in with your email), then try again.",
      [linkButton("Open the planner", `${await getRequestOrigin()}/account`)],
    );
  }
  if (memberships.length === 0) {
    return privately("Only a campaign's DM or GM can connect it to a channel, and you aren't running any campaigns.");
  }
  const buttons = memberships.map(({ campaign }) => ({
    type: 2,
    style: campaign.discordChannelId === interaction.channel_id ? 2 : 1,
    label: `${campaign.name}${campaign.discordChannelId === interaction.channel_id ? " (connected here)" : ""}`.slice(0, 80),
    custom_id: `connect:${campaign.id}`,
  }));
  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) rows.push({ type: 1, components: buttons.slice(i, i + 5) });
  return privately("Which campaign should post its sessions in this channel?", rows);
}

async function connectClick(interaction: Interaction, campaignId: string) {
  const memberships = (await dmCampaignsOf(discordUserOf(interaction).id)) ?? [];
  const campaign = memberships.find((m) => m.campaign.id === campaignId)?.campaign;
  if (!campaign || !interaction.channel_id) {
    return { type: Callback.UPDATE_MESSAGE, data: { content: "Only the campaign's DM or GM can do that.", components: [] } };
  }
  const firstConnect = !campaign.discordChannelId;
  await prisma.campaign.update({
    where: { id: campaign.id },
    data: {
      discordChannelId: interaction.channel_id,
      discordGuildId: interaction.guild_id ?? null,
      // Moving to another channel keeps whatever the DM has chosen since.
      ...(firstConnect
        ? { discordWebhookEvents: campaign.discordWebhookEvents.filter((t) => !QUIET_WITH_BOT.includes(t)) }
        : {}),
    },
  });
  return {
    type: Callback.UPDATE_MESSAGE,
    data: {
      content:
        `Done! **${campaign.name}** will post here from now on. Session posts get RSVP buttons and keep ` +
        "track of who's coming, and updates to a session are posted as replies to it. Choose which events get " +
        "posted, and who can join from Discord, in the campaign's settings on the planner.",
      components: [],
    },
  };
}

/** A text box's value from a submitted pop-up: inside a Label (the current
 * format) or an action row (the older one). */
function modalValue(interaction: Interaction, customId: string) {
  return (interaction.data?.components ?? [])
    .flatMap((row) => [row.component, ...(row.components ?? [])])
    .find((c) => c?.custom_id === customId)?.value;
}

// ---------- Who clicked ----------

type CampaignForClick = { id: string; name: string; discordAutoJoin: boolean; discordChannelId: string | null };

/**
 * The campaign membership of whoever clicked a button. Someone who isn't in
 * the campaign yet either joins on the spot (if the DM allows that, and only
 * from the campaign's own channel) or gets a private link to join with their
 * Discord account; then `response` is the reply to send instead.
 */
async function memberForClick(
  interaction: Interaction,
  campaign: CampaignForClick,
  link: {
    join: JoinTarget;
    joinText: string;
    joinButton: string;
  },
): Promise<
  | { membership: { id: string; userId: string; role: "DM" | "PLAYER" }; welcome: boolean }
  | { response: unknown }
> {
  const discordUser = discordUserOf(interaction);
  let user = await plannerUserFor(discordUser.id);
  if (user?.disabled) return { response: privately("Your planner account has been disabled. Ask your admin.") };
  if (await isRemovedFromCampaign(campaign.id, { userId: user?.id, discordId: discordUser.id })) {
    return {
      response: privately(`The ${(await campaignTerms(campaign.id)).gm} removed you from **${campaign.name}**. Ask them if you'd like to rejoin.`),
    };
  }

  // Discord-made accounts from before pictures were copied get theirs now.
  // Only accounts with no picture and no password: never one someone chose.
  const avatar = discordAvatarUrl(discordUser);
  if (user && avatar) {
    await prisma.user.updateMany({
      where: { id: user.id, image: null, passwordHash: null, avatarUpdatedAt: null },
      data: { image: avatar },
    });
  }

  const membership = user
    ? await prisma.campaignMember.findUnique({
        where: { campaignId_userId: { campaignId: campaign.id, userId: user.id } },
      })
    : null;
  if (membership) return { membership, welcome: false };

  const canAutoJoin =
    campaign.discordAutoJoin && !!interaction.channel_id && interaction.channel_id === campaign.discordChannelId;
  if (!canAutoJoin) {
    const token = createJoinToken({ discordId: discordUser.id, campaignId: campaign.id, ...link.join });
    return {
      response: privately(
        `You're not in **${campaign.name}** on the planner yet. Join once with your Discord account and ` +
          `${link.joinText}. After that, these buttons just work.`,
        [linkButton(link.joinButton, `${await getRequestOrigin()}/discord/join?token=${token}`)],
      ),
    };
  }
  user ??= await createUserFromDiscord(discordUser, interaction.member?.nick);
  const joined = await addPlayerToCampaign(campaign.id, user.id);
  await enqueue("discord.give-role", { campaignId: campaign.id, discordUserId: discordUser.id });
  return { membership: joined, welcome: true };
}

// ---------- RSVP buttons ----------

async function rsvpClick(interaction: Interaction, sessionId: string, status: RsvpAnswer) {
  const session = await prisma.sessionProposal.findUnique({
    where: { id: sessionId },
    select: {
      title: true,
      startsAt: true,
      campaignId: true,
      campaign: { select: { name: true, discordAutoJoin: true, discordChannelId: true, kind: true } },
    },
  });
  if (!session) return privately("That session doesn't exist any more.");
  if (session.campaign.kind === "ONE_SHOT") {
    return privately("In a one-shot, your seat is your RSVP. If you can't make it, give up your seat.");
  }

  const who = await memberForClick(interaction, { id: session.campaignId, ...session.campaign }, {
    join: { sessionId, status },
    joinText: "your answer will be saved",
    joinButton: "Join and answer",
  });
  if ("response" in who) return who.response;
  const { membership, welcome } = who;

  if (membership.role === "DM") return privately("You're the DM of this one, so there's nothing to RSVP.");

  if (await rsvpNeedsReason(sessionId, membership.id, status)) {
    return {
      type: Callback.MODAL,
      data: {
        custom_id: `reason:${sessionId}`,
        title: "Can't make it after all?",
        components: [
          {
            type: 18, // label
            label: "Let the group know why",
            description: "So they can decide whether to still run it.",
            component: { type: 4, custom_id: "reason", style: 2, max_length: 500, required: true },
          },
        ],
      },
    };
  }

  await recordRsvp({ campaignId: session.campaignId, proposalId: sessionId, membership, status });
  const what = `**${session.title || "the session"}** on ${when(session.startsAt)}`;
  return privately(
    `${welcome ? `Welcome to **${session.campaign.name}**! ` : ""}You're down as **${LABEL[status]}** for ${what}.` +
      (status === "NO" ? "" : await clashNotice(membership.userId, sessionId)),
  );
}

// ---------- One-shot seats ----------

/** "Claim a seat" / "Join the waitlist" and "Can't make it anymore" on a
 * one-shot's post. Only for people with a planner account linked to their
 * Discord: everyone else gets a link to sign in with Discord first. */
async function seatClick(interaction: Interaction, campaignId: string, action: "take" | "leave") {
  const oneShot = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { name: true, kind: true },
  });
  if (!oneShot || oneShot.kind !== "ONE_SHOT") return privately("That one-shot doesn't exist any more.");
  const user = await plannerUserFor(discordUserOf(interaction).id);
  if (user?.disabled) return privately("Your planner account has been disabled. Ask your admin.");
  const origin = await getRequestOrigin();
  if (!user) {
    return privately(
      `To ${action === "take" ? "claim a seat in" : "change your seat in"} **${oneShot.name}**, sign in to the planner ` +
        "with your Discord account once (or link Discord in your account settings). After that, this button just works.",
      [linkButton("Open the planner", `${origin}/one-shots`)],
    );
  }
  const session = await oneShotSession(campaignId);
  const game = session ? ` on ${when(session.startsAt)}` : "";

  if (action === "take") {
    const result = await signUp(campaignId, user.id);
    switch (result.outcome) {
      case "seated":
        return privately(
          `You've got a seat in **${oneShot.name}**${game}! If you can't make it after all, click ` +
            "**Can't make it anymore** so someone else gets it." + (session ? await clashNotice(user.id, session.id) : ""),
        );
      case "already-seated":
        return privately(`You already have a seat in **${oneShot.name}**.`);
      case "waitlisted":
      case "already-waiting":
        return privately(
          `${result.outcome === "waitlisted" ? "It's full, so you're" : "You're already"} **#${result.position} on the waitlist** ` +
            `for **${oneShot.name}**. You'll get a seat, and a ping, as soon as one comes free.`,
        );
    }
  }
  if (await giveUpSeat(campaignId, user.id)) {
    return privately(`You gave up your seat in **${oneShot.name}**. Thanks for letting someone else have it!`);
  }
  if (await leaveWaitlist(campaignId, user.id)) return privately(`You're off the waitlist for **${oneShot.name}**.`);
  return privately(`You don't have a seat in **${oneShot.name}**.`);
}

/** A heads-up about other sessions at the same time they're already booked
 * for, to add to their RSVP reply. Empty if there are none. */
async function clashNotice(userId: string, sessionId: string) {
  const clashes = await sessionClashes(userId, sessionId);
  if (clashes.length === 0) return "";
  const lines = clashes.map(
    (c) => `- **${c.title || "A session"}** (${c.campaignName}), ${when(c.startsAt)}, which ${clashReason[c.as]}`,
  );
  return `\n\n**Heads-up: this overlaps ${clashes.length === 1 ? "another session" : "other sessions"}:**\n${lines.join("\n")}`;
}

async function reasonSubmit(interaction: Interaction, sessionId: string) {
  const reason = modalValue(interaction, "reason");

  const session = await prisma.sessionProposal.findUnique({
    where: { id: sessionId },
    select: { title: true, startsAt: true, campaignId: true },
  });
  const user = await plannerUserFor(discordUserOf(interaction).id);
  const membership =
    session && user && !user.disabled
      ? await prisma.campaignMember.findUnique({
          where: { campaignId_userId: { campaignId: session.campaignId, userId: user.id } },
        })
      : null;
  if (!session || !membership) return privately("I couldn't save that. Try answering on the website.");

  await recordRsvp({ campaignId: session.campaignId, proposalId: sessionId, membership, status: "NO", reason });
  return privately(`Thanks for letting everyone know. You're down as **Can't make it** for **${session.title || "the session"}**.`);
}

// ---------- Date polls ----------

/** The poll's Vote button: opens the private voting panel. */
async function pollVoteClick(interaction: Interaction, pollId: string) {
  const poll = await prisma.datePoll.findUnique({
    where: { id: pollId },
    select: { campaignId: true, campaign: { select: { name: true, discordAutoJoin: true, discordChannelId: true } } },
  });
  if (!poll) return privately("That poll doesn't exist any more.");

  const who = await memberForClick(interaction, { id: poll.campaignId, ...poll.campaign }, {
    join: { pollId },
    joinText: "you can vote on the dates",
    joinButton: "Join and vote",
  });
  if ("response" in who) return who.response;
  if (who.membership.role === "DM") {
    return privately(
      `You're the ${(await campaignTerms(poll.campaignId)).gm} of this one: players vote, and you pick the date on the planner.`,
    );
  }

  const welcome = who.welcome ? `Welcome to **${poll.campaign.name}**!` : undefined;
  const panel = await pollVotePanel(pollId, who.membership.id, welcome);
  if (!panel) return privately("This poll is closed.");
  return privately(panel.content, panel.components);
}

/** A change in one of the panel's two lists: saved straight away. */
async function pollListChange(interaction: Interaction, pollId: string, choice: "YES" | "MAYBE") {
  const poll = await prisma.datePoll.findUnique({ where: { id: pollId }, select: { campaignId: true } });
  const user = await plannerUserFor(discordUserOf(interaction).id);
  const membership =
    poll && user && !user.disabled
      ? await prisma.campaignMember.findUnique({
          where: { campaignId_userId: { campaignId: poll.campaignId, userId: user.id } },
        })
      : null;
  if (!poll || !membership || !canVoteInPolls(membership)) {
    return { type: Callback.UPDATE_MESSAGE, data: { content: "I couldn't save that. Try voting on the website.", components: [] } };
  }

  await saveVotesFromList({ pollId, memberId: membership.id, choice, optionIds: interaction.data?.values ?? [] });
  await enqueue("discord.refresh-poll", { pollId }, { key: pollId });
  const panel = await pollVotePanel(pollId, membership.id, "Saved.");
  if (!panel) return { type: Callback.UPDATE_MESSAGE, data: { content: "This poll is closed.", components: [] } };
  return { type: Callback.UPDATE_MESSAGE, data: { content: panel.content, components: panel.components } };
}

/** The player (not the DM) behind a click on a poll they're in, or null. */
async function pollPlayer(interaction: Interaction, pollId: string) {
  const poll = await prisma.datePoll.findUnique({ where: { id: pollId }, select: { campaignId: true } });
  const user = await plannerUserFor(discordUserOf(interaction).id);
  const membership =
    poll && user && !user.disabled
      ? await prisma.campaignMember.findUnique({
          where: { campaignId_userId: { campaignId: poll.campaignId, userId: user.id } },
        })
      : null;
  return poll && membership && canVoteInPolls(membership) ? { campaignId: poll.campaignId, membership } : null;
}

/** "Suggest another date" in the voting panel: a pop-up for the date and
 * time, the time filled in with the poll's usual start. */
async function pollSuggestClick(interaction: Interaction, pollId: string) {
  if (!(await pollPlayer(interaction, pollId))) return privately("I couldn't do that. Try suggesting the date on the website.");
  const timeZone = getServerTimeZone();
  const box = (customId: string, label: string, description: string, extra: object) => ({
    type: 18, // label
    label,
    description,
    component: { type: 4, custom_id: customId, style: 1, required: true, max_length: 40, ...extra },
  });
  return {
    type: Callback.MODAL,
    data: {
      custom_id: `pollsuggestform:${pollId}`,
      title: "Suggest another date",
      components: [
        box("date", "Date", "Day first, like 26.12 or 26.12.2027", { placeholder: "26.12" }),
        box("time", "Start time", `24-hour clock, ${timeZone.replace(/_/g, " ")} time`, {
          value: await usualPollTime(pollId, timeZone),
        }),
      ],
    },
  };
}

/** The suggested date from the pop-up: added like on the site (counting the
 * suggester as a Yes), and the panel shows it. */
async function pollSuggestSubmit(interaction: Interaction, pollId: string) {
  const player = await pollPlayer(interaction, pollId);
  if (!player) return privately("I couldn't do that. Try suggesting the date on the website.");

  const timeZone = getServerTimeZone();
  const read = readDateAndTime(modalValue(interaction, "date") ?? "", modalValue(interaction, "time") ?? "", timeZone);
  let notice: string;
  if ("error" in read) {
    notice = `Couldn't add that date: ${read.error}`;
  } else {
    try {
      await addPollDate({ campaignId: player.campaignId, pollId, membership: player.membership, startsAt: read.date });
      await enqueue("discord.refresh-poll", { pollId }, { key: pollId });
      notice = `Added <t:${Math.floor(read.date.getTime() / 1000)}:F>, and you're marked as a Yes for it.`;
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      notice = `Couldn't add that date: ${e.message}`;
    }
  }
  const panel = await pollVotePanel(pollId, player.membership.id, notice);
  if (!panel) return { type: Callback.UPDATE_MESSAGE, data: { content: notice, components: [] } };
  return { type: Callback.UPDATE_MESSAGE, data: { content: panel.content, components: panel.components } };
}

// ---------- /next, /poll, /planner nudge ----------

const NOT_CONNECTED =
  "This channel isn't connected to a campaign. Its DM or GM can connect it with `/planner connect`.";

/** The campaign whose posts go to this channel (preferring one the person
 * is in, should two campaigns share a channel). */
async function campaignForChannel(interaction: Interaction) {
  if (!interaction.channel_id) return null;
  const campaigns = await prisma.campaign.findMany({
    // One-shots share their campaign's channel, but commands are about the campaign.
    where: { discordChannelId: interaction.channel_id, kind: "CAMPAIGN" },
    select: { id: true, name: true },
    orderBy: { createdAt: "asc" },
  });
  if (campaigns.length <= 1) return campaigns[0] ?? null;
  const user = await plannerUserFor(discordUserOf(interaction).id);
  const mine = user
    ? await prisma.campaignMember.findFirst({
        where: { userId: user.id, campaignId: { in: campaigns.map((c) => c.id) } },
        select: { campaignId: true },
      })
    : null;
  return campaigns.find((c) => c.id === mine?.campaignId) ?? campaigns[0];
}

const wantsToShare = (interaction: Interaction) =>
  interaction.data?.options?.some((o) => o.name === "share" && o.value === true) ?? false;

const nextSessionOf = (campaignId: string) =>
  prisma.sessionProposal.findFirst({
    where: { campaignId, status: { in: ["PROPOSED", "CONFIRMED"] }, startsAt: { gt: new Date() } },
    orderBy: { startsAt: "asc" },
    select: { id: true, title: true, startsAt: true },
  });

const openPollOf = (campaignId: string) =>
  prisma.datePoll.findFirst({
    where: { campaignId, status: "OPEN" },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true },
  });

/** /next: the next session, privately, with RSVP buttons. With `share`,
 * posted to the channel as a post that keeps itself up to date. */
async function nextCommand(interaction: Interaction) {
  const campaign = await campaignForChannel(interaction);
  if (!campaign) return privately(NOT_CONNECTED);
  const session = await nextSessionOf(campaign.id);
  if (!session) {
    const poll = await openPollOf(campaign.id);
    return privately(
      `No session is planned for **${campaign.name}** yet.` +
        (poll ? " There's a date poll open, though: `/poll` brings it up." : ""),
    );
  }

  const announcement = {
    title: "Next session",
    url: `${await getRequestOrigin()}/campaigns/${campaign.id}/sessions/${session.id}`,
  };
  if (wantsToShare(interaction)) {
    await enqueue("discord.post-session", { channelId: interaction.channel_id!, sessionId: session.id, embed: announcement });
    return privately("Posted it in the channel.");
  }
  const message = await sessionMessage(session.id, announcement);
  if (!message) return privately("That session doesn't exist any more.");
  return { type: Callback.MESSAGE, data: { ...message, flags: EPHEMERAL, allowed_mentions: { parse: [] } } };
}

/** /poll: the open date poll, privately, with its Vote button. With
 * `share`, posted to the channel as a post that keeps itself up to date. */
async function pollCommand(interaction: Interaction) {
  const campaign = await campaignForChannel(interaction);
  if (!campaign) return privately(NOT_CONNECTED);
  const poll = await openPollOf(campaign.id);
  if (!poll) return privately(`There's no date poll open for **${campaign.name}** right now.`);

  const announcement = {
    title: "Which date works for you?",
    url: `${await getRequestOrigin()}/campaigns/${campaign.id}/polls/${poll.id}`,
  };
  if (wantsToShare(interaction)) {
    await enqueue("discord.post-poll", { channelId: interaction.channel_id!, pollId: poll.id, embed: announcement });
    return privately("Posted it in the channel.");
  }
  const message = await pollMessage(poll.id, announcement);
  if (!message) return privately("That poll doesn't exist any more.");
  return { type: Callback.MESSAGE, data: { ...message, flags: EPHEMERAL, allowed_mentions: { parse: [] } } };
}

/**
 * /planner nudge (DM only): a message in the channel that @mentions only
 * the players who haven't answered the next session (leaving out anyone
 * away that day) or haven't voted in the open poll, with the buttons to
 * answer right there.
 */
async function nudgeCommand(interaction: Interaction) {
  const campaign = await campaignForChannel(interaction);
  if (!campaign) return privately(NOT_CONNECTED);
  const user = await plannerUserFor(discordUserOf(interaction).id);
  const dm =
    user && !user.disabled
      ? await prisma.campaignMember.findFirst({ where: { campaignId: campaign.id, userId: user.id, role: "DM" } })
      : null;
  if (!dm) return privately(`Only the campaign's ${(await campaignTerms(campaign.id)).gm} can nudge players.`);

  const [players, session, poll] = await Promise.all([
    prisma.campaignMember.findMany({
      where: { campaignId: campaign.id, role: "PLAYER" },
      orderBy: { joinedAt: "asc" },
      select: { id: true, userId: true, user: { select: { name: true, email: true, discordUserId: true } } },
    }),
    nextSessionOf(campaign.id),
    openPollOf(campaign.id),
  ]);
  const nameOf = (p: (typeof players)[number]) => p.user.name ?? p.user.email ?? "Someone";

  let sessionWaiting: typeof players = [];
  if (session) {
    const answered = new Set(
      (
        await prisma.rsvp.findMany({
          where: { sessionProposalId: session.id, status: { not: "PENDING" } },
          select: { memberId: true },
        })
      ).map((r) => r.memberId),
    );
    const away = new Set(awayOn(await loadCampaignAway(campaign.id), groupDay(session.startsAt)).map((a) => a.userId));
    sessionWaiting = players.filter((p) => !answered.has(p.id) && !away.has(p.userId));
  }
  let pollWaiting: typeof players = [];
  if (poll) {
    const voted = new Set(
      (
        await prisma.datePollVote.findMany({ where: { option: { pollId: poll.id } }, select: { memberId: true } })
      ).map((v) => v.memberId),
    );
    pollWaiting = players.filter((p) => !voted.has(p.id));
  }
  if (!session && !poll) return privately("There's no upcoming session or open poll to nudge about.");
  if (sessionWaiting.length === 0 && pollWaiting.length === 0) {
    return privately("Everyone has answered. Nothing to nudge.");
  }

  const origin = await getRequestOrigin();
  const lines: string[] = [];
  const components: unknown[] = [];
  if (session && sessionWaiting.length) {
    lines.push(
      `**${session.title || "Next session"}**, ${when(session.startsAt)}`,
      `Not answered yet: ${sessionWaiting.map(nameOf).join(", ")}`,
    );
    const message = await sessionMessage(session.id, {
      title: "Next session",
      url: `${origin}/campaigns/${campaign.id}/sessions/${session.id}`,
    });
    components.push(...(message?.components ?? []));
  }
  if (poll && pollWaiting.length) {
    if (lines.length) lines.push("");
    lines.push(`**Date poll: ${poll.title || "Find a date for the next session"}**`, `Not voted yet: ${pollWaiting.map(nameOf).join(", ")}`);
    components.push({
      type: 1,
      components: [{ type: 2, style: 1, label: "Vote on dates", custom_id: pollVoteButtonId(poll.id) }],
    });
  }

  const nudged = [...new Set([...sessionWaiting, ...pollWaiting].map((p) => p.user.discordUserId).filter((id): id is string => !!id))];
  return {
    type: Callback.MESSAGE,
    data: {
      content: `${nudged.map((id) => `<@${id}>`).join(" ")}${nudged.length ? " " : ""}The ${(await campaignTerms(campaign.id)).gm} is waiting for your answer:`,
      embeds: [{ title: "Still waiting on you", description: lines.join("\n"), color: 0xe0a33a, footer: { text: campaign.name } }],
      components,
      allowed_mentions: { parse: [], users: nudged },
    },
  };
}

// ---------- /recap ----------

/** /recap: the latest recap, privately. With `share`, for the channel. */
async function recapCommand(interaction: Interaction) {
  const campaign = await campaignForChannel(interaction);
  if (!campaign) return privately(NOT_CONNECTED);
  const session = await prisma.sessionProposal.findFirst({
    where: { campaignId: campaign.id, status: "COMPLETED", recap: { not: null } },
    orderBy: { startsAt: "desc" },
    select: { id: true, title: true, startsAt: true, recap: true, inWorldDate: true, recapAuthor: { select: { name: true } } },
  });
  if (!session?.recap?.trim()) {
    return privately(
      `Nobody has written a recap for **${campaign.name}** yet. Anyone in the campaign can, on a session's page once it's been played.`,
    );
  }

  const origin = await getRequestOrigin();
  const url = `${origin}/campaigns/${campaign.id}/sessions/${session.id}`;
  const { text, cut } = recapForDiscord(session.recap, origin);
  const embed = {
    author: { name: "Previously on…" },
    title: session.title || "Last session",
    url,
    description: `${session.inWorldDate ? `*${session.inWorldDate}* · ` : ""}Played ${when(session.startsAt)}\n\n${text}${cut ? `\n\n[Read the rest on the planner](${url})` : ""}`,
    color: 0x6c8ebf,
    footer: { text: session.recapAuthor?.name ? `${campaign.name} · written by ${session.recapAuthor.name}` : campaign.name },
  };
  return {
    type: Callback.MESSAGE,
    data: {
      embeds: [embed],
      components: [linkButton("Open in planner", url)],
      flags: wantsToShare(interaction) ? undefined : EPHEMERAL,
      allowed_mentions: { parse: [] },
    },
  };
}

// ---------- /away ----------

/** The planner account behind a command, or the reply to send instead. */
async function commandUser(interaction: Interaction): Promise<{ userId: string } | { response: unknown }> {
  const user = await plannerUserFor(discordUserOf(interaction).id);
  if (user?.disabled) return { response: privately("Your planner account has been disabled. Ask your admin.") };
  if (!user) {
    return {
      response: privately(
        "Your Discord account isn't linked to the planner yet. Sign in to the planner with Discord once " +
          "(or link Discord on your account page), then try again.",
        [linkButton("Open the planner", `${await getRequestOrigin()}/account`)],
      ),
    };
  }
  return { userId: user.id };
}

const optionValue = (options: CommandOption[], name: string) => {
  const value = options.find((o) => o.name === name)?.value;
  return typeof value === "string" ? value : undefined;
};

const awayLabel = (p: { startsOn: string; endsOn: string; note: string | null }) =>
  `${formatDayRange(p.startsOn, p.endsOn)}${p.note ? ` (${p.note})` : ""}`;

/**
 * /away add: days you can't play. The reply lists any upcoming sessions in
 * those days, with a button to say you can't make each one (nothing is
 * declined automatically, as on the site).
 */
async function awayAddCommand(interaction: Interaction, options: CommandOption[]) {
  const who = await commandUser(interaction);
  if ("response" in who) return who.response;

  const today = groupToday();
  const from = readDay(optionValue(options, "from") ?? "", today);
  if ("error" in from) return privately(from.error);
  const toText = optionValue(options, "to");
  const to = toText ? readDay(toText, from.day) : from;
  if ("error" in to) return privately(to.error);

  const period = await createAwayPeriod(who.userId, {
    startsOn: from.day,
    endsOn: to.day,
    note: optionValue(options, "note"),
  });

  // Upcoming sessions on those days, in campaigns they play in.
  const sessions = await prisma.sessionProposal.findMany({
    where: {
      status: { in: ["PROPOSED", "CONFIRMED"] },
      startsAt: {
        gt: new Date(),
        gte: new Date(new Date(`${period.startsOn}T00:00:00Z`).getTime() - 86_400_000),
        lte: new Date(new Date(`${period.endsOn}T00:00:00Z`).getTime() + 2 * 86_400_000),
      },
      campaign: { members: { some: { userId: who.userId, role: "PLAYER" } } },
    },
    orderBy: { startsAt: "asc" },
    select: {
      id: true,
      title: true,
      startsAt: true,
      campaign: { select: { name: true } },
      rsvps: { where: { member: { userId: who.userId } }, select: { status: true } },
    },
  });
  const clashes = sessions.filter((s) => {
    const day = groupDay(s.startsAt);
    return period.startsOn <= day && day <= period.endsOn;
  });

  const lines = [`Got it: you're away **${awayLabel(period)}**. Everyone in your campaigns sees it on the planner.`];
  const components: unknown[] = [];
  if (clashes.length) {
    const answer = { YES: "you said you're in", MAYBE: "you said maybe", NO: "you can't make it", PENDING: "you haven't answered" } as const;
    lines.push("", "Sessions on those days:");
    for (const s of clashes) {
      const status = s.rsvps[0]?.status ?? "PENDING";
      lines.push(`- **${s.title || "Session"}** (${s.campaign.name}), ${when(s.startsAt)}: ${answer[status]}`);
      if (status !== "NO" && components.length < 5) {
        components.push({
          type: 1,
          components: [
            {
              type: 2,
              style: 4,
              label: `Can't make it: ${s.title || "Session"}`.slice(0, 80),
              custom_id: rsvpButtonId(s.id, "NO"),
            },
          ],
        });
      }
    }
    if (components.length) lines.push("", "Your answers aren't changed for you. If you can't come, say so:");
  }
  return privately(lines.join("\n"), components.length ? components : undefined);
}

/** Your upcoming away dates, with a list to pick ones to remove. */
async function awayListPanel(userId: string, notice?: string) {
  const periods = await upcomingAwayOf(userId);
  const head = notice ? `${notice}\n\n` : "";
  if (periods.length === 0) {
    return { content: `${head}You have no away dates coming up. Add some with \`/away add\`.`, components: [] };
  }
  const shown = periods.slice(0, 25);
  return {
    content: `${head}**Your away dates**\n${periods.map((p) => `- ${awayLabel(p)}`).join("\n")}`,
    components: [
      {
        type: 1,
        components: [
          {
            type: 3, // string select
            custom_id: "awayremove",
            placeholder: "Remove away dates…",
            min_values: 1,
            max_values: shown.length,
            options: shown.map((p) => ({
              label: formatDayRange(p.startsOn, p.endsOn).slice(0, 100),
              description: p.note?.slice(0, 100) || undefined,
              value: p.id,
            })),
          },
        ],
      },
    ],
  };
}

/** /away list: your upcoming away dates, privately. */
async function awayListCommand(interaction: Interaction) {
  const who = await commandUser(interaction);
  if ("response" in who) return who.response;
  const panel = await awayListPanel(who.userId);
  return privately(panel.content, panel.components.length ? panel.components : undefined);
}

/** Picking dates in /away list's dropdown removes them. */
async function awayRemoveChange(interaction: Interaction) {
  const who = await commandUser(interaction);
  if ("response" in who) return who.response;
  const removed = await deleteAwayPeriods(who.userId, interaction.data?.values ?? []);
  const panel = await awayListPanel(who.userId, removed ? `Removed ${removed === 1 ? "those dates" : `${removed} away periods`}.` : undefined);
  return { type: Callback.UPDATE_MESSAGE, data: { content: panel.content, components: panel.components } };
}

// ---------- /planner role ----------

/**
 * /planner role (DM only): a Discord role to @mention for news for the whole
 * group (a new session, a move, a cancellation, a new date poll) instead of
 * each player. Without a role, goes back to mentioning each player.
 */
async function roleCommand(interaction: Interaction) {
  const campaign = await campaignForChannel(interaction);
  if (!campaign) return privately(NOT_CONNECTED);
  const user = await plannerUserFor(discordUserOf(interaction).id);
  const dm =
    user && !user.disabled
      ? await prisma.campaignMember.findFirst({ where: { campaignId: campaign.id, userId: user.id, role: "DM" } })
      : null;
  if (!dm) {
    return privately(`Only the campaign's ${(await campaignTerms(campaign.id)).gm} can choose who gets @mentioned.`);
  }

  const roleId = interaction.data?.options?.[0]?.options?.find((o) => o.name === "role")?.value;
  if (typeof roleId !== "string") {
    await prisma.campaign.update({ where: { id: campaign.id }, data: { discordRoleId: null, discordRoleName: null } });
    return privately(`Announcements for **${campaign.name}** will @mention each player again.`);
  }
  if (roleId === interaction.guild_id) {
    return privately("Pick a role, not @everyone. Make one for your players if you don't have one yet.");
  }

  const role = interaction.data?.resolved?.roles?.[roleId];
  await prisma.campaign.update({
    where: { id: campaign.id },
    data: { discordRoleId: roleId, discordRoleName: role?.name ?? null, discordGuildId: interaction.guild_id ?? undefined },
  });
  const lines = [
    `Announcements for **${campaign.name}** (a new session, a change of time or place, a cancellation, a new date poll) ` +
      `will now @mention <@&${roleId}> instead of each player. Reminders and \`/planner nudge\` still mention just the people they're for.`,
  ];
  if (role && !role.mentionable) {
    lines.push(
      "",
      `**Heads-up:** <@&${roleId}> isn't set to be mentionable, so the ping only works if I have the **Mention @everyone, ` +
        "@here and All Roles** permission. Otherwise turn on **Allow anyone to @mention this role** in Server Settings → Roles.",
    );
  }
  return privately(lines.join("\n"));
}
