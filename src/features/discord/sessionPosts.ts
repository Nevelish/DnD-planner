import "server-only";
import type { Prisma, RsvpStatus } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { discordApi } from "@/features/discord/api";
import { groupDay, loadCampaignAway } from "@/features/calendar/away";
import { awayOn } from "@/features/calendar/awayDays";
import { describePlace } from "@/features/sessions/place";
import { isUpcoming, signupsClosedReason } from "@/features/one-shots/rules";
import { campaignTerms } from "@/features/campaigns/terms";

export type DiscordEmbed = {
  author?: { name: string };
  title: string;
  description?: string;
  url?: string;
  color?: number;
  footer?: { text: string };
  timestamp?: string;
  fields?: { name: string; value: string; inline?: boolean }[];
};

type DiscordMessage = { id: string; channel_id: string };

/** Button ids: "rsvp:<sessionId>:YES". Discord allows up to 100 characters. */
export const rsvpButtonId = (sessionId: string, status: "YES" | "MAYBE" | "NO") => `rsvp:${sessionId}:${status}`;

function rsvpButtons(sessionId: string, url?: string, foundryUrl?: string | null) {
  return [
    {
      type: 1, // action row (at most five buttons)
      components: [
        { type: 2, style: 3, label: "I'm in", custom_id: rsvpButtonId(sessionId, "YES") },
        { type: 2, style: 2, label: "Maybe", custom_id: rsvpButtonId(sessionId, "MAYBE") },
        { type: 2, style: 4, label: "Can't make it", custom_id: rsvpButtonId(sessionId, "NO") },
        ...(url ? [{ type: 2, style: 5, label: "Open in planner", url }] : []),
        ...(foundryUrl ? [{ type: 2, style: 5, label: "Join on Foundry", url: foundryUrl }] : []),
      ],
    },
  ];
}

/** One-shot seat buttons: "seat:<campaignId>:take" claims a seat (or a
 * place on the waitlist), "seat:<campaignId>:leave" gives it up. */
export const seatButtonId = (campaignId: string, action: "take" | "leave") => `seat:${campaignId}:${action}`;

function seatButtons(input: {
  campaignId: string;
  full: boolean;
  closed: boolean;
  url?: string;
  foundryUrl?: string | null;
}) {
  return [
    {
      type: 1,
      components: [
        {
          type: 2,
          style: input.full ? 1 : 3,
          label: input.closed ? "Sign-ups closed" : input.full ? "Join the waitlist" : "Claim a seat",
          custom_id: seatButtonId(input.campaignId, "take"),
          disabled: input.closed,
        },
        { type: 2, style: 4, label: "Can't make it anymore", custom_id: seatButtonId(input.campaignId, "leave") },
        ...(input.url ? [{ type: 2, style: 5, label: "Open in planner", url: input.url }] : []),
        ...(input.foundryUrl ? [{ type: 2, style: 5, label: "Join on Foundry", url: input.foundryUrl }] : []),
      ],
    },
  ];
}

const excerpt = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

const LINE = { YES: "Going", MAYBE: "Maybe", NO: "Can't make it" } as const;

const STATUS_COLOR = { PROPOSED: 0x3a7ca5, CONFIRMED: 0x57a64a, CANCELLED: 0xd9534f, COMPLETED: 0x8a8a8a } as const;

/** Discord renders <t:…> in each reader's own timezone and language. */
const at = (date: Date, style: "F" | "R") => `<t:${Math.floor(date.getTime() / 1000)}:${style}>`;

const CARD_SELECT = {
  title: true,
  status: true,
  startsAt: true,
  format: true,
  location: true,
  campaignId: true,
  rsvps: { select: { status: true, memberId: true } },
  campaign: {
    select: {
      name: true,
      foundryUrl: true,
      kind: true,
      description: true,
      seats: true,
      signupClosesAt: true,
      characterNote: true,
      owner: { select: { name: true, email: true } },
      waitlist: { orderBy: { position: "asc" }, select: { user: { select: { name: true, email: true } } } },
      members: {
        where: { role: "PLAYER" },
        orderBy: { joinedAt: "asc" },
        select: { id: true, userId: true, user: { select: { name: true, email: true } } },
      },
    },
  },
} satisfies Prisma.SessionProposalSelect;

/**
 * A bot post about a session, as it should look right now: what was
 * announced (e.g. "New session proposed") above the session's current
 * title, time, status and place, then who's answered what. Built fresh each
 * time, so a reschedule or confirmation shows on the original post.
 */
async function sessionCard(sessionId: string, announcement: Pick<DiscordEmbed, "title" | "url">) {
  const session = await loadCardSession(sessionId);
  if (!session) return null;
  if (session.campaign.kind === "ONE_SHOT") return oneShotCard(session, announcement);

  const answer = new Map<string, RsvpStatus>(session.rsvps.map((r) => [r.memberId, r.status]));
  const away = new Set(awayOn(await loadCampaignAway(session.campaignId), groupDay(session.startsAt)).map((a) => a.userId));
  const groups: Record<"YES" | "MAYBE" | "NO" | "PENDING" | "AWAY", string[]> = { YES: [], MAYBE: [], NO: [], PENDING: [], AWAY: [] };
  for (const member of session.campaign.members) {
    const name = member.user.name ?? member.user.email ?? "Someone";
    const status = answer.get(member.id) ?? "PENDING";
    if (status === "PENDING" && away.has(member.userId)) groups.AWAY.push(name);
    else groups[status].push(name);
  }

  const fields = (["YES", "MAYBE", "NO"] as const).map((status) => ({
    name: `${LINE[status]} (${groups[status].length})`,
    value: groups[status].join(", ") || "—",
    inline: true,
  }));
  if (groups.PENDING.length) fields.push({ name: `No reply yet (${groups.PENDING.length})`, value: groups.PENDING.join(", "), inline: false });
  if (groups.AWAY.length) fields.push({ name: `Away (${groups.AWAY.length})`, value: groups.AWAY.join(", "), inline: false });

  const status = session.status as keyof typeof STATUS_COLOR | "DRAFT";
  const lines = [`${at(session.startsAt, "F")} (${at(session.startsAt, "R")})`];
  if (status === "PROPOSED") {
    lines.push(`Proposed: answer below so the ${(await campaignTerms(session.campaignId)).gm} knows who's in.`);
  }
  if (status === "CONFIRMED") lines.push("**Confirmed**: it's on!");
  if (status === "CANCELLED") lines.push("**Cancelled**");
  if (status === "COMPLETED") lines.push("Played");
  const place = describePlace(session.format, session.location);
  if (place) lines.push(place);

  const embed: DiscordEmbed = {
    author: { name: announcement.title },
    title: session.title || "Next session",
    url: announcement.url,
    description: lines.join("\n"),
    color: status === "DRAFT" ? STATUS_COLOR.PROPOSED : STATUS_COLOR[status],
    footer: { text: session.campaign.name },
    fields,
  };
  // Online (or not said) sessions link to the campaign's Foundry, if it has one.
  const foundryUrl = session.format !== "IN_PERSON" ? session.campaign.foundryUrl : null;
  const open = status === "PROPOSED" || status === "CONFIRMED";
  return { embed, components: open ? rsvpButtons(sessionId, announcement.url, foundryUrl) : [] };
}

type CardSession = NonNullable<Awaited<ReturnType<typeof loadCardSession>>>;
const loadCardSession = (id: string) => prisma.sessionProposal.findUnique({ where: { id }, select: CARD_SELECT });

/**
 * A one-shot's post: the pitch, who's running it, the seats (who has them)
 * and the waitlist, with buttons to claim a seat or give it up instead of
 * the usual RSVPs. Joining the game is the RSVP.
 */
function oneShotCard(session: CardSession, announcement: Pick<DiscordEmbed, "title" | "url">) {
  const c = session.campaign;
  const names = (list: { user: { name: string | null; email: string | null } }[]) =>
    list.map((m) => m.user.name ?? m.user.email ?? "Someone");
  const seated = names(c.members);
  const waiting = names(c.waitlist);
  const seats = c.seats ?? 0;
  const closedReason = signupsClosedReason(c, session);
  const upcoming = isUpcoming(session);

  const lines = [`${at(session.startsAt, "F")} (${at(session.startsAt, "R")})`];
  const place = describePlace(session.format, session.location);
  if (place) lines.push(place);
  lines.push(`Run by ${c.owner.name ?? c.owner.email ?? "someone"}`);
  if (session.status === "CANCELLED") lines.push("**Cancelled**");
  else if (session.status === "COMPLETED") lines.push("Played");
  else if (!upcoming) lines.push("Under way");
  else if (closedReason) lines.push("**Sign-ups are closed.**");
  else if (seated.length >= seats) lines.push("**Full**: join the waitlist, and you'll get the next seat that comes free.");
  else {
    const left = seats - seated.length;
    lines.push(`**${left} ${left === 1 ? "seat" : "seats"} left**: claim one below.`);
    if (c.signupClosesAt) lines.push(`Sign-ups close ${at(c.signupClosesAt, "R")}.`);
  }
  if (c.description) lines.push("", excerpt(c.description, 600));
  if (c.characterNote) lines.push("", `**Characters:** ${excerpt(c.characterNote, 300)}`);

  const fields = [{ name: `Seats (${seated.length}/${seats})`, value: seated.join(", ") || "—", inline: false }];
  if (waiting.length) fields.push({ name: `Waitlist (${waiting.length})`, value: waiting.join(", "), inline: false });

  const status = session.status as keyof typeof STATUS_COLOR | "DRAFT";
  const embed: DiscordEmbed = {
    author: { name: announcement.title },
    title: session.title || c.name,
    url: announcement.url,
    description: lines.join("\n"),
    color: status === "DRAFT" ? STATUS_COLOR.PROPOSED : STATUS_COLOR[status],
    footer: { text: "One-shot" },
    fields,
  };
  const foundryUrl = session.format !== "IN_PERSON" ? c.foundryUrl : null;
  return {
    embed,
    components: upcoming
      ? seatButtons({ campaignId: session.campaignId, full: seated.length >= seats, closed: !!closedReason, url: announcement.url, foundryUrl })
      : [],
  };
}

/**
 * Posts a session announcement to the campaign's channel as the bot, with
 * RSVP buttons and the current answers, and remembers the message so the
 * answers on it can be kept up to date.
 */
export async function postSessionMessage(input: {
  channelId: string;
  sessionId: string;
  embed: DiscordEmbed;
  content?: string;
  mentionDiscordIds?: string[];
  /** Discord roles to @mention, e.g. the campaign's players role. */
  mentionRoleIds?: string[];
}) {
  const card = await sessionCard(input.sessionId, input.embed);
  if (!card) return;
  const message = await discordApi<DiscordMessage>("POST", `/channels/${input.channelId}/messages`, {
    content: input.content || undefined,
    embeds: [card.embed],
    components: card.components,
    allowed_mentions: { parse: [], users: input.mentionDiscordIds ?? [], roles: input.mentionRoleIds ?? [] },
  });
  if (!message?.id) return;
  await prisma.discordSessionMessage.create({
    data: {
      sessionProposalId: input.sessionId,
      channelId: input.channelId,
      messageId: message.id,
      embed: input.embed as Prisma.InputJsonValue,
    },
  });
}

/** Posts anything else (no buttons) to the campaign's channel as the bot. */
export async function postChannelMessage(input: {
  channelId: string;
  embed: DiscordEmbed;
  content?: string;
  mentionDiscordIds?: string[];
  /** Discord roles to @mention, e.g. the campaign's players role. */
  mentionRoleIds?: string[];
}) {
  return discordApi<DiscordMessage>("POST", `/channels/${input.channelId}/messages`, {
    content: input.content || undefined,
    embeds: [input.embed],
    allowed_mentions: { parse: [], users: input.mentionDiscordIds ?? [], roles: input.mentionRoleIds ?? [] },
  });
}

/**
 * Brings every bot post about a session up to date: its time, status and
 * place, the latest answers, and no buttons once the session is cancelled
 * or has been played. Fire-and-forget from anywhere that changes RSVPs or
 * the session.
 */
export async function refreshSessionMessages(sessionId: string) {
  const messages = await prisma.discordSessionMessage.findMany({ where: { sessionProposalId: sessionId } });
  await Promise.all(
    messages.map(async (m) => {
      const card = await sessionCard(sessionId, m.embed as DiscordEmbed);
      if (!card) return;
      await discordApi("PATCH", `/channels/${m.channelId}/messages/${m.messageId}`, {
        embeds: [card.embed],
        components: card.components,
      });
    }),
  );
}

/**
 * Posts an update about a session (moved, confirmed, cancelled, a reminder)
 * as a reply to the bot's post about it in this channel, so everything about
 * one session stays together. Returns false if there's no post to reply to.
 */
export async function replyToSessionMessage(input: {
  channelId: string;
  sessionId: string;
  embed: DiscordEmbed;
  content?: string;
  mentionDiscordIds?: string[];
  /** Discord roles to @mention, e.g. the campaign's players role. */
  mentionRoleIds?: string[];
}) {
  const original = await prisma.discordSessionMessage.findFirst({
    where: { sessionProposalId: input.sessionId, channelId: input.channelId },
    orderBy: { createdAt: "desc" },
  });
  if (!original) return false;
  await discordApi("POST", `/channels/${input.channelId}/messages`, {
    content: input.content || undefined,
    embeds: [input.embed],
    message_reference: { message_id: original.messageId, channel_id: input.channelId, fail_if_not_exists: false },
    allowed_mentions: { parse: [], users: input.mentionDiscordIds ?? [], roles: input.mentionRoleIds ?? [], replied_user: false },
  });
  return true;
}

/** A session's card and buttons, as a message body, for replies that
 * aren't stored posts (e.g. /next). */
export async function sessionMessage(sessionId: string, announcement: Pick<DiscordEmbed, "title" | "url">) {
  const card = await sessionCard(sessionId, announcement);
  if (!card) return null;
  return { embeds: [card.embed], components: card.components };
}

/** The session id in an in-app link like /campaigns/abc/sessions/xyz. */
export function sessionIdFromLink(link: string | undefined): string | null {
  return link?.match(/\/sessions\/([^/?#]+)$/)?.[1] ?? null;
}
