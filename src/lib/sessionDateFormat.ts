import "server-only";

import { prisma } from "@/lib/prisma";
import { getRequestTimeZone } from "@/lib/timezone";
import {
  formatSessionDateTimeInTimeZone,
  type DateTimePrefs,
} from "@/lib/dateFormat";

// The pure formatters live in dateFormat.ts; pages import them from here
// along with getDateTimePrefs.
export * from "@/lib/dateFormat";

/** Fixed Norwegian-style (24h, day-before-month) format for text that's
 * shared across every viewer at once — in-app notification bodies and
 * Discord embeds — which can't be personalized since one string is stored
 * for every recipient. Rendered in the timezone of whoever triggered it
 * (the browser making this request). For anything rendered to one specific
 * signed-in viewer, use the *ForUser formatters (dateFormat.ts) instead. */
export async function formatSessionDateTime(date: Date): Promise<string> {
  return formatSessionDateTimeInTimeZone(date, await getRequestTimeZone());
}

/** Reads one user's saved clock/date-order preference (see User.timeFormat
 * / User.dateFormat) plus their browser's timezone, for pages rendering
 * dates to that specific viewer. */
export async function getDateTimePrefs(userId: string): Promise<DateTimePrefs> {
  const [prefs, timeZone] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { timeFormat: true, dateFormat: true },
    }),
    getRequestTimeZone(),
  ]);
  return { ...prefs, timeZone };
}

