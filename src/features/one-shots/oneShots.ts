import "server-only";

import { prisma, type PrismaTx } from "@/lib/prisma";
import { createNotification } from "@/features/notifications/notifications";
import { isRemovedFromCampaign } from "@/features/campaigns/membership";
import { refreshSessionMessages, replyToSessionMessage } from "@/features/discord/sessionPosts";
import { getRequestOrigin } from "@/lib/requestOrigin";
import { UserError } from "@/lib/userError";
import { isUpcoming, signupsClosedReason } from "@/features/one-shots/rules";
import { campaignTerms } from "@/features/campaigns/terms";
import { enqueue } from "@/lib/jobs/queue";

export { isUpcoming, signupsClosedReason };

/**
 * One-shots: a campaign of one game, with a limited number of seats that
 * anyone with an account can claim. Once they're taken, people join a
 * waitlist, and whoever is first on it gets a seat as soon as one comes free
 * (someone gives theirs up, the DM removes someone or adds seats).
 *
 * Everything that changes who's seated locks the one-shot's row first, so two
 * people clicking for the last seat at once can't both get it.
 */

/** What the bot posts about for a one-shot, once it's announced. Joins and
 * leaves show on the post itself instead. */
export const ONE_SHOT_DISCORD_EVENTS = [
  "SESSION_RESCHEDULED",
  "SESSION_CANCELLED",
  "SESSION_REMINDER",
  "RECAP_POSTED",
] as const;

type Tx = PrismaTx;

const lock = (tx: Tx, campaignId: string) =>
  tx.$queryRaw`SELECT id FROM "Campaign" WHERE id = ${campaignId} FOR UPDATE`;

/** The one game a one-shot is for: its first session that isn't a draft. */
export function oneShotSession(campaignId: string, db: Tx | typeof prisma = prisma) {
  return db.sessionProposal.findFirst({
    where: { campaignId, status: { not: "DRAFT" } },
    orderBy: { startsAt: "asc" },
    select: { id: true, title: true, startsAt: true, status: true },
  });
}

/** Gives someone a seat: a player, going to the game. */
async function seat(tx: Tx, campaignId: string, userId: string) {
  const member = await tx.campaignMember.create({ data: { campaignId, userId, role: "PLAYER" } });
  const upcoming = await tx.sessionProposal.findMany({
    where: { campaignId, status: { in: ["PROPOSED", "CONFIRMED"] }, startsAt: { gt: new Date() } },
    select: { id: true },
  });
  if (upcoming.length) {
    await tx.rsvp.createMany({
      data: upcoming.map((s) => ({ sessionProposalId: s.id, memberId: member.id, status: "YES" as const })),
    });
  }
  await tx.oneShotWaitlist.deleteMany({ where: { campaignId, userId } });
  return member;
}

const nameOf = (u: { name: string | null; email: string | null }) => u.name ?? u.email ?? "Someone";

export type SignUpResult =
  | { outcome: "seated" | "already-seated" }
  | { outcome: "waitlisted" | "already-waiting"; position: number };

/**
 * Claims a seat in a one-shot, or a place on its waitlist if they're all
 * taken. Throws a UserError when sign-ups are closed, or the DM removed them.
 */
export async function signUp(campaignId: string, userId: string): Promise<SignUpResult> {
  if (await isRemovedFromCampaign(campaignId, { userId })) {
    throw new UserError(`The ${(await campaignTerms(campaignId)).gm} removed you from this one-shot.`);
  }
  const result = await prisma.$transaction(async (tx): Promise<SignUpResult> => {
    await lock(tx, campaignId);
    const oneShot = await tx.campaign.findUnique({
      where: { id: campaignId },
      select: { kind: true, seats: true, signupClosesAt: true },
    });
    if (!oneShot || oneShot.kind !== "ONE_SHOT") throw new UserError("That one-shot doesn't exist any more.");

    const member = await tx.campaignMember.findUnique({ where: { campaignId_userId: { campaignId, userId } } });
    if (member?.role === "DM") throw new UserError("You're running this one.");
    if (member) return { outcome: "already-seated" };
    const waiting = await tx.oneShotWaitlist.findUnique({ where: { campaignId_userId: { campaignId, userId } } });
    if (waiting) return { outcome: "already-waiting", position: await placeInLine(tx, campaignId, waiting.position) };

    const closed = signupsClosedReason(oneShot, await oneShotSession(campaignId, tx));
    if (closed) throw new UserError(closed);

    const seated = await tx.campaignMember.count({ where: { campaignId, role: "PLAYER" } });
    if (seated < (oneShot.seats ?? 0)) {
      await seat(tx, campaignId, userId);
      return { outcome: "seated" };
    }
    const last = await tx.oneShotWaitlist.aggregate({ where: { campaignId }, _max: { position: true } });
    await tx.oneShotWaitlist.create({ data: { campaignId, userId, position: (last._max.position ?? 0) + 1 } });
    return { outcome: "waitlisted", position: await tx.oneShotWaitlist.count({ where: { campaignId } }) };
  });

  if (result.outcome === "seated") await tellDmAboutSeat(campaignId, userId, "claimed a seat in");
  if (result.outcome === "seated" || result.outcome === "waitlisted") await enqueue("discord.refresh-one-shot", { campaignId }, { key: campaignId });
  return result;
}

/** Where someone is on the waitlist, counting from 1. */
const placeInLine = (tx: Tx, campaignId: string, position: number) =>
  tx.oneShotWaitlist.count({ where: { campaignId, position: { lte: position } } });

/** Their place on a one-shot's waitlist (from 1), or null if they're not on it. */
export async function waitlistPlace(campaignId: string, userId: string) {
  const entry = await prisma.oneShotWaitlist.findUnique({ where: { campaignId_userId: { campaignId, userId } } });
  return entry ? placeInLine(prisma, campaignId, entry.position) : null;
}

async function tellDmAboutSeat(campaignId: string, userId: string, what: string) {
  const [oneShot, user] = await Promise.all([
    prisma.campaign.findUniqueOrThrow({
      where: { id: campaignId },
      select: { name: true, ownerId: true, seats: true, _count: { select: { members: { where: { role: "PLAYER" } } } } },
    }),
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true } }),
  ]);
  await createNotification({
    recipientId: oneShot.ownerId,
    campaignId,
    type: "MEMBER_JOINED",
    title: `${nameOf(user)} ${what} ${oneShot.name}`,
    body: `${oneShot._count.members} of ${oneShot.seats ?? 0} seats taken.`,
    link: `/campaigns/${campaignId}`,
  });
}

/** Takes someone off a one-shot's waitlist. Returns whether they were on it. */
export async function leaveWaitlist(campaignId: string, userId: string) {
  const { count } = await prisma.oneShotWaitlist.deleteMany({ where: { campaignId, userId } });
  if (count) await enqueue("discord.refresh-one-shot", { campaignId }, { key: campaignId });
  return count > 0;
}

/**
 * A player gives up their seat (in the app or from Discord): the DM is told,
 * and the first person on the waitlist gets it. Returns whether they had one.
 */
export async function giveUpSeat(campaignId: string, userId: string) {
  const member = await prisma.campaignMember.findUnique({ where: { campaignId_userId: { campaignId, userId } } });
  if (!member) return false;
  if (member.role === "DM") throw new UserError("You're running this one. Cancel the game instead.");
  await prisma.campaignMember.delete({ where: { id: member.id } });

  const [oneShot, user] = await Promise.all([
    prisma.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { name: true, ownerId: true } }),
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true } }),
  ]);
  await createNotification({
    recipientId: oneShot.ownerId,
    campaignId,
    type: "MEMBER_LEFT",
    title: `${nameOf(user)} gave up their seat in ${oneShot.name}`,
    link: `/campaigns/${campaignId}`,
  });
  await afterSeatFreed(campaignId);
  return true;
}

/** After a seat came free (or more were added): fills it from the waitlist
 * and updates the post. Safe to call for any campaign. */
export async function afterSeatFreed(campaignId: string) {
  const kind = await prisma.campaign.findUnique({ where: { id: campaignId }, select: { kind: true } });
  if (kind?.kind !== "ONE_SHOT") return;
  await fillSeats(campaignId);
  await enqueue("discord.refresh-one-shot", { campaignId }, { key: campaignId });
}

/**
 * Gives free seats to the people first on the waitlist, as long as the game
 * is still to come, and tells each of them: in the app, on their phone, and
 * with a ping in the one-shot's Discord post. Returns who got one.
 */
export async function fillSeats(campaignId: string) {
  const promoted = await prisma.$transaction(async (tx) => {
    await lock(tx, campaignId);
    const oneShot = await tx.campaign.findUnique({ where: { id: campaignId }, select: { kind: true, seats: true } });
    if (oneShot?.kind !== "ONE_SHOT") return [];
    if (!isUpcoming(await oneShotSession(campaignId, tx))) return [];

    let free = (oneShot.seats ?? 0) - (await tx.campaignMember.count({ where: { campaignId, role: "PLAYER" } }));
    const promoted: string[] = [];
    if (free <= 0) return promoted;
    const line = await tx.oneShotWaitlist.findMany({
      where: { campaignId },
      orderBy: { position: "asc" },
      select: { userId: true, user: { select: { disabled: true } } },
    });
    for (const entry of line) {
      if (free <= 0) break;
      if (entry.user.disabled) continue;
      await seat(tx, campaignId, entry.userId);
      promoted.push(entry.userId);
      free--;
    }
    return promoted;
  });
  if (promoted.length) await tellPromoted(campaignId, promoted);
  return promoted;
}

async function tellPromoted(campaignId: string, userIds: string[]) {
  const oneShot = await prisma.campaign.findUniqueOrThrow({
    where: { id: campaignId },
    select: { name: true, discordChannelId: true },
  });
  const session = await oneShotSession(campaignId);
  for (const userId of userIds) {
    await createNotification({
      recipientId: userId,
      type: "ONE_SHOT_SEAT",
      title: `You got a seat in ${oneShot.name}`,
      body: "A seat came free, so you're in. If you can't make it any more, give it up so the next person gets it.",
      link: `/campaigns/${campaignId}`,
    });
    await tellDmAboutSeat(campaignId, userId, "got a seat from the waitlist in");
  }

  if (!oneShot.discordChannelId || !session) return;
  const pinged = await prisma.user.findMany({
    where: { id: { in: userIds }, discordUserId: { not: null }, NOT: { mutedMentionTypes: { has: "ONE_SHOT_SEAT" } } },
    select: { discordUserId: true },
  });
  const mentions = pinged.map((u) => u.discordUserId!);
  await replyToSessionMessage({
    channelId: oneShot.discordChannelId,
    sessionId: session.id,
    content: mentions.map((id) => `<@${id}>`).join(" ") || undefined,
    mentionDiscordIds: mentions,
    embed: {
      title: userIds.length === 1 ? "A seat came free" : "Seats came free",
      description: `${mentions.length ? "You're" : "The next on the waitlist are"} in! See you at the table.`,
      url: `${await getRequestOrigin()}/campaigns/${campaignId}`,
      color: 0x57a64a,
      footer: { text: oneShot.name },
    },
  }).catch(() => {});
}

/** Job "discord.refresh-one-shot": brings the one-shot's Discord post up to
 * date (seats, waitlist, buttons). */
export async function refreshOneShotPost(campaignId: string) {
  const session = await oneShotSession(campaignId);
  if (session) await refreshSessionMessages(session.id);
}
