// How date suggestions are judged, as plain functions: who can make an
// evening, which evenings are worth suggesting, and in what order.
// dateSuggestions.ts loads the data; suggestionRules.test.ts checks these.

import { minutesOf, type AvailabilityWindow } from "@/features/calendar/availabilityDays";
import { overlaps } from "@/features/sessions/timing";

export type PlayerAnswer = "free" | "unknown" | "not-usually" | "away" | "busy";

export type DateSuggestion = {
  /** When the session would start. */
  startsAt: string;
  players: { name: string; answer: PlayerAnswer }[];
  free: number;
};

/** The `count` days after `day` ("YYYY-MM-DD"), starting the day after. */
export function daysAfter(day: string, count: number): string[] {
  const first = new Date(`${day}T12:00:00Z`);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(first);
    d.setUTCDate(d.getUTCDate() + i + 1);
    return d.toISOString().slice(0, 10);
  });
}

/** 1 = Monday … 7 = Sunday, for "YYYY-MM-DD". */
export const isoWeekday = (day: string) => ((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

/** How someone stands for a session from `start` for `durationMinutes`, on group day `day`. */
export function answerFor(input: {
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
  if (input.booked.some((b) => overlaps(b, input))) return "busy";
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
 * One evening as a suggestion, or null if it isn't worth suggesting: the DM
 * can't make it (away, busy, or not their usual evening), or no player is
 * free or might be.
 */
export function suggestionFor(
  start: Date,
  dm: PlayerAnswer | null,
  players: { name: string; answer: PlayerAnswer }[],
): DateSuggestion | null {
  if (dm && ["away", "busy", "not-usually"].includes(dm)) return null;
  const free = players.filter((p) => p.answer === "free").length;
  const unknown = players.filter((p) => p.answer === "unknown").length;
  if (free + unknown === 0) return null;
  return { startsAt: start.toISOString(), players, free };
}

/** Most players free first, then fewest who can't, then soonest. */
export function rankSuggestions(suggestions: DateSuggestion[]): DateSuggestion[] {
  const cant = (s: DateSuggestion) => s.players.filter((p) => p.answer !== "free" && p.answer !== "unknown").length;
  return [...suggestions].sort((a, b) => b.free - a.free || cant(a) - cant(b) || a.startsAt.localeCompare(b.startsAt));
}
