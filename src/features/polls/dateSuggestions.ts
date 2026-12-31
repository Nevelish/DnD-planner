import "server-only";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

import { prisma } from "@/lib/prisma";
import { groupDay, loadCampaignAway } from "@/features/calendar/away";
import { awayOn } from "@/features/calendar/awayDays";
import { bookedByUser } from "@/features/sessions/doubleBooking";
import { minutesOf, type AvailabilityWindow } from "@/features/calendar/availabilityDays";
import { getServerTimeZone } from "@/lib/timezone";

const DAYS_AHEAD = 28;
const MAX_SUGGESTIONS = 6;

export type PlayerAnswer = "free" | "unknown" | "not-usually" | "away" | "busy";

export type DateSuggestion = {
  /** When the session would start. */
  startsAt: string;
  players: { name: string; answer: PlayerAnswer }[];
  free: number;
};

/** The start time most of the campaign's recent sessions had, as "19:00" in
 * the group's timezone, to suggest dates at. */
export async function usualStartTime(campaignId: string) {
  const timeZone = getServerTimeZone();
  const recent = await prisma.sessionProposal.findMany({
    where: { campaignId, status: { not: "DRAFT" } },
    orderBy: { startsAt: "desc" },
    take: 10,
    select: { startsAt: true },
  });
  const counts = new Map<string, number>();
  for (const s of recent) {
    const time = formatInTimeZone(s.startsAt, timeZone, "HH:mm");
    counts.set(time, (counts.get(time) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "19:00";
}

/** How someone stands for a session from `start` for `durationMinutes`, on group day `day`. */
function answerFor(input: {
  windows: AvailabilityWindow[];
  away: boolean;
  booked: { start: Date; end: Date }[];
  weekday: number;
  startMinute: number;
  durationMinutes: number;
  start: Date;
  end: Date;
}): PlayerAnswer {
  if (input.away) return "away";
  if (input.booked.some((b) => b.start < input.end && b.end > input.start)) return "busy";
  if (input.windows.length === 0) return "unknown";
  const window = input.windows.find((w) => w.weekday === input.weekday);
  if (!window) return "not-usually";
  const from = minutesOf(window.startTime) ?? 0;
  const to = Math.max(minutesOf(window.endTime) ?? 0, 0);
  const until = to >= 1439 ? 1440 : to; // "23:59" means until late
  // A session running past midnight needs the evening to last until midnight.
  const endMinute = Math.min(input.startMinute + input.durationMinutes, 1440);
  return from <= input.startMinute && until >= endMinute ? "free" : "not-usually";
}

/**
 * The evenings in the next four weeks that suit the most players for a
 * session starting at `startTime` (group timezone), from their usual
 * availability, away dates and other sessions they're booked for. Evenings
 * the DM can't do are left out. Players who haven't said when they can
 * usually play count as "no info", not as busy.
 */
export async function suggestDates(input: {
  campaignId: string;
  startTime: string;
  durationMinutes: number;
  now?: Date;
}): Promise<{ suggestions: DateSuggestion[]; playersWithAvailability: number; playerCount: number }> {
  const timeZone = getServerTimeZone();
  const startMinute = minutesOf(input.startTime) ?? 19 * 60;
  const startTime = `${String(Math.floor(startMinute / 60) % 24).padStart(2, "0")}:${String(startMinute % 60).padStart(2, "0")}`;
  const now = input.now ?? new Date();

  const members = await prisma.campaignMember.findMany({
    where: { campaignId: input.campaignId },
    orderBy: { joinedAt: "asc" },
    select: {
      role: true,
      userId: true,
      user: { select: { name: true, email: true, availability: { select: { weekday: true, startTime: true, endTime: true } } } },
    },
  });
  const players = members.filter((m) => m.role === "PLAYER");
  const dm = members.find((m) => m.role === "DM");

  const firstDay = new Date(`${groupDay(now)}T12:00:00Z`);
  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => {
    const d = new Date(firstDay);
    d.setUTCDate(d.getUTCDate() + i + 1); // from tomorrow
    return d.toISOString().slice(0, 10);
  });
  const lastEnd = fromZonedTime(`${days.at(-1)}T23:59:00`, timeZone);
  const [away, booked] = await Promise.all([
    loadCampaignAway(input.campaignId),
    bookedByUser(members.map((m) => m.userId), now, new Date(lastEnd.getTime() + input.durationMinutes * 60_000)),
  ]);

  const suggestions: DateSuggestion[] = [];
  for (const day of days) {
    const start = fromZonedTime(`${day}T${startTime}:00`, timeZone);
    const end = new Date(start.getTime() + input.durationMinutes * 60_000);
    const weekday = ((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
    const awayIds = new Set(awayOn(away, day).map((a) => a.userId));
    const answerOf = (m: (typeof members)[number]) =>
      answerFor({
        windows: m.user.availability,
        away: awayIds.has(m.userId),
        booked: booked.get(m.userId) ?? [],
        weekday,
        startMinute,
        durationMinutes: input.durationMinutes,
        start,
        end,
      });

    if (dm && ["away", "busy", "not-usually"].includes(answerOf(dm))) continue;
    const answers = players.map((p) => ({ name: p.user.name ?? p.user.email ?? "Someone", answer: answerOf(p) }));
    const free = answers.filter((a) => a.answer === "free").length;
    const unknown = answers.filter((a) => a.answer === "unknown").length;
    if (free + unknown === 0) continue;
    suggestions.push({ startsAt: start.toISOString(), players: answers, free });
  }

  // Most players free first, then fewest who can't, then soonest.
  const cant = (s: DateSuggestion) => s.players.filter((p) => p.answer !== "free" && p.answer !== "unknown").length;
  suggestions.sort((a, b) => b.free - a.free || cant(a) - cant(b) || a.startsAt.localeCompare(b.startsAt));

  return {
    suggestions: suggestions.slice(0, MAX_SUGGESTIONS),
    playersWithAvailability: players.filter((p) => p.user.availability.length > 0).length,
    playerCount: players.length,
  };
}
