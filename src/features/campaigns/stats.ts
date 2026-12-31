import "server-only";

import { prisma } from "@/lib/prisma";
import { cameTo } from "@/features/sessions/attendance";
import { sessionMinutes } from "@/features/sessions/timing";

// Matches the fallback used everywhere else a session has no length.

type Played = {
  id: string;
  title: string | null;
  startsAt: Date;
  minutes: number;
  hasRecap: boolean;
  recapAuthorId: string | null;
  inWorldDate: string | null;
  came: Set<string>; // member ids of who was there (see cameTo)
};

export type PlayerStats = {
  memberId: string;
  name: string;
  /** Played sessions they were at. */
  sessions: number;
  /** Played sessions since they joined. */
  eligible: number;
  bestStreak: number;
  currentStreak: number;
};

export type Highlights = {
  sessions: number;
  minutes: number;
  longest: { id: string; title: string | null; startsAt: Date; minutes: number } | null;
  first: Date | null;
  last: Date | null;
  recaps: number;
  /** The first and last in-world dates set on sessions, if any. */
  story: { from: string; to: string } | null;
  topRecapWriter: { name: string; recaps: number } | null;
};

export type YearInReview = Highlights & {
  year: number;
  busiestMonth: { month: string; sessions: number } | null;
  newPlayers: string[];
  /** Players who were at every session that year (that they could be at). */
  everySession: string[];
  mostSessions: { names: string[]; sessions: number } | null;
};

export type CampaignStats = Highlights & {
  cancelled: number;
  averageMinutes: number | null;
  /** The day of the week most sessions were on, and roughly how often. */
  usualDay: string | null;
  averageGapDays: number | null;
  players: PlayerStats[];
  /** Years with played sessions, newest first. */
  years: number[];
};

const nameOf = (u: { name: string | null; email: string | null }) => u.name ?? u.email ?? "Someone";

function mostCommon<T>(values: T[]): { value: T; count: number } | null {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: { value: T; count: number } | null = null;
  for (const [value, count] of counts) if (!best || count > best.count) best = { value, count };
  return best;
}

/** Played sessions, in order, and the campaign's players. */
async function load(campaignId: string) {
  const [sessions, cancelled, members] = await Promise.all([
    prisma.sessionProposal.findMany({
      where: { campaignId, status: "COMPLETED" },
      orderBy: { startsAt: "asc" },
      select: {
        id: true,
        title: true,
        startsAt: true,
        durationMinutes: true,
        recap: true,
        recapAuthorId: true,
        inWorldDate: true,
        attendanceTakenAt: true,
        attendance: { select: { memberId: true } },
        rsvps: { where: { status: "YES" }, select: { memberId: true, status: true } },
      },
    }),
    prisma.sessionProposal.count({ where: { campaignId, status: "CANCELLED" } }),
    prisma.campaignMember.findMany({
      where: { campaignId, role: "PLAYER" },
      orderBy: { joinedAt: "asc" },
      select: { id: true, userId: true, joinedAt: true, user: { select: { name: true, email: true } } },
    }),
  ]);
  const played: Played[] = sessions.map((s) => ({
    id: s.id,
    title: s.title,
    startsAt: s.startsAt,
    minutes: sessionMinutes(s),
    hasRecap: !!s.recap?.trim(),
    recapAuthorId: s.recapAuthorId,
    inWorldDate: s.inWorldDate,
    came: cameTo(s),
  }));
  return { played, cancelled, members };
}

type Member = Awaited<ReturnType<typeof load>>["members"][number];

async function highlights(played: Played[]): Promise<Highlights> {
  const longest = played.reduce<Played | null>((best, s) => (!best || s.minutes > best.minutes ? s : best), null);
  const dated = played.filter((s) => s.inWorldDate);
  const writer = mostCommon(played.filter((s) => s.hasRecap && s.recapAuthorId).map((s) => s.recapAuthorId!));
  const writerUser = writer
    ? await prisma.user.findUnique({ where: { id: writer.value }, select: { name: true, email: true } })
    : null;
  return {
    sessions: played.length,
    minutes: played.reduce((sum, s) => sum + s.minutes, 0),
    longest: longest && { id: longest.id, title: longest.title, startsAt: longest.startsAt, minutes: longest.minutes },
    first: played[0]?.startsAt ?? null,
    last: played.at(-1)?.startsAt ?? null,
    recaps: played.filter((s) => s.hasRecap).length,
    story: dated.length ? { from: dated[0].inWorldDate!, to: dated.at(-1)!.inWorldDate! } : null,
    topRecapWriter: writer && writerUser ? { name: nameOf(writerUser), recaps: writer.count } : null,
  };
}

function playerStats(played: Played[], members: Member[]): PlayerStats[] {
  return members.map((m) => {
    const since = played.filter((s) => s.startsAt >= m.joinedAt);
    let best = 0;
    let run = 0;
    for (const s of since) {
      run = s.came.has(m.id) ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return {
      memberId: m.id,
      name: nameOf(m.user),
      sessions: since.filter((s) => s.came.has(m.id)).length,
      eligible: since.length,
      bestStreak: best,
      currentStreak: run,
    };
  });
}

const yearOf = (date: Date, timeZone: string) =>
  Number(new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric" }).format(date));

/**
 * Everything the Stats tab shows: totals, each player's sessions and
 * streaks, and which years have a year in review. Counts played sessions
 * only. Someone was there if the DM ticked them, or, for sessions the DM
 * hasn't ticked, if they said "I'm in". Dates are grouped in `timeZone`.
 */
export async function campaignStats(campaignId: string, timeZone: string): Promise<CampaignStats> {
  const { played, cancelled, members } = await load(campaignId);
  const base = await highlights(played);
  const weekday = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "long" });
  const usual = mostCommon(played.map((s) => weekday.format(s.startsAt)));
  const gaps = played.slice(1).map((s, i) => (s.startsAt.getTime() - played[i].startsAt.getTime()) / 86_400_000);
  return {
    ...base,
    cancelled,
    averageMinutes: played.length ? Math.round(base.minutes / played.length) : null,
    usualDay: usual && usual.count >= 2 ? usual.value : null,
    averageGapDays: gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null,
    players: playerStats(played, members),
    years: [...new Set(played.map((s) => yearOf(s.startsAt, timeZone)))].sort((a, b) => b - a),
  };
}

/** One year of the campaign: what was played, who joined, who never missed one. */
export async function yearInReview(campaignId: string, year: number, timeZone: string): Promise<YearInReview> {
  const { played: all, members } = await load(campaignId);
  const played = all.filter((s) => yearOf(s.startsAt, timeZone) === year);
  const base = await highlights(played);

  const month = new Intl.DateTimeFormat("en-GB", { timeZone, month: "long" });
  const busiest = mostCommon(played.map((s) => month.format(s.startsAt)));
  const players = playerStats(played, members).filter((p) => p.eligible > 0);
  const top = Math.max(0, ...players.map((p) => p.sessions));

  return {
    ...base,
    year,
    busiestMonth: busiest && busiest.count >= 2 ? { month: busiest.value, sessions: busiest.count } : null,
    newPlayers: members.filter((m) => yearOf(m.joinedAt, timeZone) === year).map((m) => nameOf(m.user)),
    everySession: players.filter((p) => p.eligible >= 2 && p.sessions === p.eligible).map((p) => p.name),
    mostSessions: top > 0 ? { names: players.filter((p) => p.sessions === top).map((p) => p.name), sessions: top } : null,
  };
}

/** "42 hours", "3.5 hours", "45 minutes". */
export function formatHours(minutes: number) {
  if (minutes < 60) return `${minutes} minutes`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours >= 10 ? Math.round(hours) : hours} ${hours === 1 ? "hour" : "hours"}`;
}
