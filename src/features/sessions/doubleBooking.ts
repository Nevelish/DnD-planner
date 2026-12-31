import "server-only";

import { prisma } from "@/lib/prisma";
import { formatSessionDateTimeForUser, type DateTimePrefs } from "@/lib/sessionDateFormat";

/** Sessions without a set length are counted as this long, as elsewhere. */
const DEFAULT_DURATION_MINUTES = 180;
const MAX_DURATION_MS = 24 * 60 * 60_000;

const endOf = (s: { startsAt: Date; durationMinutes: number | null }) =>
  new Date(s.startsAt.getTime() + (s.durationMinutes ?? DEFAULT_DURATION_MINUTES) * 60_000);

export type Clash = {
  id: string;
  campaignId: string;
  campaignName: string;
  title: string | null;
  startsAt: Date;
  /** How they're already booked: said Yes or Maybe, or running it as DM. */
  as: "YES" | "MAYBE" | "DM";
};

/**
 * Other upcoming sessions, in any of someone's campaigns, that overlap this
 * one in time and that they're already booked for: they said Yes or Maybe,
 * or they're that campaign's DM. Only ever shown to that person.
 */
export async function sessionClashes(userId: string, sessionId: string): Promise<Clash[]> {
  const session = await prisma.sessionProposal.findUnique({
    where: { id: sessionId },
    select: { startsAt: true, durationMinutes: true },
  });
  if (!session) return [];
  const start = session.startsAt;
  const end = endOf(session);

  const others = await prisma.sessionProposal.findMany({
    where: {
      id: { not: sessionId },
      status: { in: ["PROPOSED", "CONFIRMED"] },
      // Starts before this one ends, and not so long before that it must be over.
      startsAt: { lt: end, gt: new Date(start.getTime() - MAX_DURATION_MS) },
      OR: [
        { campaign: { members: { some: { userId, role: "DM" } } } },
        { rsvps: { some: { member: { userId }, status: { in: ["YES", "MAYBE"] } } } },
      ],
    },
    orderBy: { startsAt: "asc" },
    select: {
      id: true,
      title: true,
      startsAt: true,
      durationMinutes: true,
      campaignId: true,
      campaign: { select: { name: true, members: { where: { userId }, select: { role: true } } } },
      rsvps: { where: { member: { userId } }, select: { status: true } },
    },
  });

  return others
    .filter((o) => endOf(o) > start)
    .map((o) => {
      const answer = o.rsvps[0]?.status;
      return {
        id: o.id,
        campaignId: o.campaignId,
        campaignName: o.campaign.name,
        title: o.title,
        startsAt: o.startsAt,
        as: o.campaign.members[0]?.role === "DM" ? "DM" : answer === "MAYBE" ? "MAYBE" : "YES",
      } as const;
    });
}

/** "you said you're in", for "…, which you said you're in for". */
export const clashReason = { YES: "you said you're in for", MAYBE: "you said maybe to", DM: "you're running as the DM" } as const;

export type ClashView = { id: string; href: string; title: string; campaignName: string; when: string; reason: string };

/** Clashes ready for a page: plain strings in the viewer's own date format. */
export async function clashesForPage(userId: string, sessionId: string, prefs: DateTimePrefs): Promise<ClashView[]> {
  return (await sessionClashes(userId, sessionId)).map((c) => ({
    id: c.id,
    href: `/campaigns/${c.campaignId}/sessions/${c.id}`,
    title: c.title || "a session",
    campaignName: c.campaignName,
    when: formatSessionDateTimeForUser(c.startsAt, prefs),
    reason: clashReason[c.as],
  }));
}

/** One of someone's own upcoming sessions, for checking a time against while
 * they pick it (the DM's propose and edit dialog). */
export type BookedSession = ClashView & { startsAt: string; endsAt: string };

/** An upcoming session someone is booked for, with when it ends. */
type Booked = Omit<Clash, "startsAt"> & { startsAt: Date; endsAt: Date };

/**
 * Every upcoming session someone is booked for (said Yes or Maybe, or runs
 * as DM), in any of their campaigns, to check times against while they pick
 * or vote on one. Only ever shown to that person.
 */
async function bookedSessions(userId: string): Promise<Booked[]> {
  const sessions = await prisma.sessionProposal.findMany({
    where: {
      status: { in: ["PROPOSED", "CONFIRMED"] },
      startsAt: { gt: new Date(Date.now() - MAX_DURATION_MS) },
      OR: [
        { campaign: { members: { some: { userId, role: "DM" } } } },
        { rsvps: { some: { member: { userId }, status: { in: ["YES", "MAYBE"] } } } },
      ],
    },
    orderBy: { startsAt: "asc" },
    take: 200,
    select: {
      id: true,
      title: true,
      startsAt: true,
      durationMinutes: true,
      campaignId: true,
      campaign: { select: { name: true, members: { where: { userId }, select: { role: true } } } },
      rsvps: { where: { member: { userId } }, select: { status: true } },
    },
  });
  return sessions
    .filter((s) => endOf(s).getTime() > Date.now())
    .map((s) => ({
      id: s.id,
      campaignId: s.campaignId,
      campaignName: s.campaign.name,
      title: s.title,
      startsAt: s.startsAt,
      endsAt: endOf(s),
      as: s.campaign.members[0]?.role === "DM" ? "DM" : s.rsvps[0]?.status === "MAYBE" ? "MAYBE" : "YES",
    }));
}

const toView = (b: Booked, prefs: DateTimePrefs): ClashView => ({
  id: b.id,
  href: `/campaigns/${b.campaignId}/sessions/${b.id}`,
  title: b.title || "a session",
  campaignName: b.campaignName,
  when: formatSessionDateTimeForUser(b.startsAt, prefs),
  reason: clashReason[b.as],
});

/** For the DM's propose and edit dialog, which checks as they type. */
export async function bookedSessionsOf(userId: string, prefs: DateTimePrefs): Promise<BookedSession[]> {
  return (await bookedSessions(userId)).map((b) => ({
    ...toView(b, prefs),
    startsAt: b.startsAt.toISOString(),
    endsAt: b.endsAt.toISOString(),
  }));
}

/**
 * For each of a poll's dates (id → start), the sessions someone is booked
 * for that a session of `durationMinutes` then would overlap.
 */
export async function pollDateClashes(
  userId: string,
  dates: { id: string; startsAt: Date }[],
  durationMinutes: number,
): Promise<Map<string, Booked[]>> {
  const booked = await bookedSessions(userId);
  return new Map(
    dates.map((d) => {
      const end = d.startsAt.getTime() + durationMinutes * 60_000;
      return [d.id, booked.filter((b) => b.startsAt.getTime() < end && b.endsAt.getTime() > d.startsAt.getTime())];
    }),
  );
}

/**
 * For each of these people, the upcoming sessions they're booked for (said
 * Yes or Maybe, or run as DM) that start in [from, to), with when each ends.
 * Used to leave clashing evenings out of date suggestions.
 */
export async function bookedByUser(userIds: string[], from: Date, to: Date) {
  const result = new Map<string, { start: Date; end: Date }[]>(userIds.map((id) => [id, []]));
  if (userIds.length === 0) return result;
  const sessions = await prisma.sessionProposal.findMany({
    where: {
      status: { in: ["PROPOSED", "CONFIRMED"] },
      startsAt: { gte: new Date(from.getTime() - MAX_DURATION_MS), lt: to },
      OR: [
        { campaign: { members: { some: { userId: { in: userIds }, role: "DM" } } } },
        { rsvps: { some: { member: { userId: { in: userIds } }, status: { in: ["YES", "MAYBE"] } } } },
      ],
    },
    select: {
      startsAt: true,
      durationMinutes: true,
      campaign: { select: { members: { where: { userId: { in: userIds }, role: "DM" }, select: { userId: true } } } },
      rsvps: { where: { member: { userId: { in: userIds } }, status: { in: ["YES", "MAYBE"] } }, select: { member: { select: { userId: true } } } },
    },
  });
  for (const s of sessions) {
    const who = new Set([...s.campaign.members.map((m) => m.userId), ...s.rsvps.map((r) => r.member.userId)]);
    for (const id of who) result.get(id)?.push({ start: s.startsAt, end: endOf(s) });
  }
  return result;
}
