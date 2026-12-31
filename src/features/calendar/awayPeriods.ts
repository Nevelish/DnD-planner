import "server-only";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { dayOf, groupToday } from "@/features/calendar/away";
import { UserError } from "@/lib/userError";
import { discordBotConfig } from "@/features/discord/api";
import { refreshSessionMessages } from "@/features/discord/sessionPosts";
import { refreshPollMessages } from "@/features/discord/pollPosts";

// Adding and removing away dates, the same from the website and Discord.

const MAX_UPCOMING_PERIODS = 30;
const MAX_LENGTH_DAYS = 366;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a start and end date.")
  .refine((value) => !Number.isNaN(new Date(value).getTime()), "Pick a valid date.");

const awaySchema = z
  .object({
    startsOn: day,
    endsOn: day,
    note: z.string().trim().max(100, "Keep the note under 100 characters.").optional(),
  })
  .refine((v) => v.endsOn >= v.startsOn, "The last day can't be before the first.")
  .refine(
    (v) => (new Date(v.endsOn).getTime() - new Date(v.startsOn).getTime()) / 86_400_000 < MAX_LENGTH_DAYS,
    "Away dates can cover at most a year.",
  );

/** Adds days someone can't play ("YYYY-MM-DD", inclusive). They belong to
 * the person, so every campaign they're in sees them. */
export async function createAwayPeriod(userId: string, input: { startsOn: unknown; endsOn: unknown; note?: unknown }) {
  const parsed = awaySchema.safeParse(input);
  if (!parsed.success) {
    throw new UserError(parsed.error.issues[0]?.message ?? "Pick a start and end date.");
  }
  const { startsOn, endsOn, note } = parsed.data;
  const today = groupToday();
  if (endsOn < today) {
    throw new UserError("Those days are already over.");
  }

  const upcoming = await prisma.awayPeriod.count({ where: { userId, endsOn: { gte: new Date(today) } } });
  if (upcoming >= MAX_UPCOMING_PERIODS) {
    throw new UserError("That's a lot of away dates already. Remove some first.");
  }

  const period = await prisma.awayPeriod.create({
    data: { userId, startsOn: new Date(startsOn), endsOn: new Date(endsOn), note: note || null },
  });
  void refreshAwayPosts(userId);
  return { id: period.id, startsOn, endsOn, note: period.note };
}

/** Removes some of someone's own away periods. Returns how many went. */
export async function deleteAwayPeriods(userId: string, ids: string[]) {
  const { count } = await prisma.awayPeriod.deleteMany({ where: { id: { in: ids }, userId } });
  if (count > 0) void refreshAwayPosts(userId);
  return count;
}

/** Someone's away periods that haven't ended yet, soonest first. */
export async function upcomingAwayOf(userId: string) {
  const periods = await prisma.awayPeriod.findMany({
    where: { userId, endsOn: { gte: new Date(groupToday()) } },
    orderBy: { startsOn: "asc" },
    select: { id: true, startsOn: true, endsOn: true, note: true },
  });
  return periods.map((p) => ({ id: p.id, startsOn: dayOf(p.startsOn), endsOn: dayOf(p.endsOn), note: p.note }));
}

/** The bot's posts about upcoming sessions and open polls list who's away,
 * so they're brought up to date when someone's away dates change. */
async function refreshAwayPosts(userId: string) {
  if (!discordBotConfig()) return;
  const inMyCampaigns = { campaign: { members: { some: { userId } } } };
  const [sessions, polls] = await Promise.all([
    prisma.sessionProposal.findMany({
      where: {
        ...inMyCampaigns,
        status: { in: ["PROPOSED", "CONFIRMED"] },
        startsAt: { gt: new Date() },
        discordMessages: { some: {} },
      },
      select: { id: true },
    }),
    prisma.datePoll.findMany({
      where: { ...inMyCampaigns, status: "OPEN", discordMessages: { some: {} } },
      select: { id: true },
    }),
  ]);
  await Promise.all([
    ...sessions.map((s) => refreshSessionMessages(s.id)),
    ...polls.map((p) => refreshPollMessages(p.id)),
  ]);
}
