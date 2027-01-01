// Dates and times as each person likes to read them, as plain functions
// (no request or database), so they can be unit-tested (dateFormat.test.ts).
// sessionDateFormat.ts adds the parts that read the request and database.

import { formatInTimeZone } from "date-fns-tz";
import type { TimeFormat, DateFormat } from "@prisma/client";

/** Same broadcast format, for text generated outside any request (where
 * there's no browser timezone to read), e.g. scheduled reminders. */
export function formatSessionDateTimeInTimeZone(date: Date, timeZone: string): string {
  return formatInTimeZone(date, timeZone, "EEEE d MMMM 'at' HH:mm");
}

export type DateTimePrefs = {
  timeFormat: TimeFormat;
  dateFormat: DateFormat;
  timeZone: string;
};

function timePattern(prefs: DateTimePrefs): string {
  return prefs.timeFormat === "HOUR_24" ? "HH:mm" : "h:mm a";
}

export function formatSessionDateTimeForUser(date: Date, prefs: DateTimePrefs): string {
  const dayMonth = prefs.dateFormat === "DMY" ? "d MMMM" : "MMMM d";
  return formatInTimeZone(date, prefs.timeZone, `EEEE ${dayMonth} 'at' ${timePattern(prefs)}`);
}

export function formatCompactDateTimeForUser(date: Date, prefs: DateTimePrefs): string {
  const dayMonth = prefs.dateFormat === "DMY" ? "d MMM" : "MMM d";
  return formatInTimeZone(date, prefs.timeZone, `${dayMonth} 'at' ${timePattern(prefs)}`);
}

export function formatDateOnlyForUser(date: Date, prefs: DateTimePrefs): string {
  return formatInTimeZone(
    date,
    prefs.timeZone,
    prefs.dateFormat === "DMY" ? "d MMMM yyyy" : "MMMM d, yyyy",
  );
}

/** date-fns' startOfWeek weekStartsOn value: Monday for the Norwegian/
 * European DMY convention, Sunday for the US MDY one. */
export function weekStartsOnForUser(prefs: DateTimePrefs): 0 | 1 {
  return prefs.dateFormat === "DMY" ? 1 : 0;
}
