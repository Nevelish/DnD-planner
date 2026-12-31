"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getCurrentUserId, requireDM } from "@/lib/permissions";
import { UserError } from "@/lib/userError";
import { minutesOf } from "@/features/calendar/availabilityDays";
import { suggestDates } from "@/features/polls/dateSuggestions";

/**
 * Replaces the signed-in user's usual weekly availability: for each weekday
 * they can usually play, from when to when (group timezone).
 */
export async function saveWeeklyAvailability(days: { weekday: number; startTime: string; endTime: string }[]) {
  const userId = await getCurrentUserId();
  if (!userId) throw new UserError("You must be signed in.");
  if (!Array.isArray(days) || days.length > 7) throw new UserError("Pick at most one time per day.");

  const seen = new Set<number>();
  const rows = days.map((d) => {
    const weekday = Number(d?.weekday);
    if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7 || seen.has(weekday)) {
      throw new UserError("Pick at most one time per day.");
    }
    seen.add(weekday);
    const start = minutesOf(String(d.startTime));
    const end = minutesOf(String(d.endTime));
    if (start === null || end === null || start >= 1440) throw new UserError("Pick a valid time for each day.");
    if (end <= start) throw new UserError("Each day's end has to be after its start. Use 24:00 for midnight.");
    return { userId, weekday, startTime: String(d.startTime), endTime: String(d.endTime) };
  });

  await prisma.$transaction([
    prisma.weeklyAvailability.deleteMany({ where: { userId } }),
    prisma.weeklyAvailability.createMany({ data: rows }),
  ]);
  revalidatePath("/calendar");
}

/** For the DM making a date poll: the evenings that suit the most players. */
export async function suggestPollDates(campaignId: string, input: { startTime: string; durationMinutes: number }) {
  await requireDM(campaignId);
  if (minutesOf(String(input.startTime)) === null) throw new UserError("Pick a start time.");
  const durationMinutes = Number(input.durationMinutes);
  if (!Number.isInteger(durationMinutes) || durationMinutes < 30 || durationMinutes > 12 * 60) {
    throw new UserError("Pick a session length.");
  }
  return suggestDates({ campaignId, startTime: String(input.startTime), durationMinutes });
}
