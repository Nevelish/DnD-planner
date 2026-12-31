// The rules of a repeating schedule ("every other Friday at 19:00, drafted a
// week ahead"), as plain functions of the rule and the time. recurring.ts
// loads the rule and saves the draft; schedule.test.ts checks the rules.
//
// All date maths happens on the group's wall clock (the rule's timezone), so
// "19:00" stays 19:00 across daylight saving time, whatever timezone the
// server itself runs in.

import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export type RepeatRule = {
  intervalWeeks: number;
  /** 0 = Sunday … 6 = Saturday, as Date#getDay. */
  dayOfWeek: number;
  /** Minutes after midnight, e.g. 1140 for 19:00. */
  timeOfDayMinutes: number;
  /** The group's IANA timezone. */
  timezone: string;
  /** The schedule starts on the first matching day on or after this. */
  anchorDate: Date;
  /** How many days ahead a draft is made. */
  leadTimeDays: number;
};

const DAY_MS = 24 * 60 * 60_000;
const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" plus `days`, as calendar days. */
function addDays(day: string, days: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

/** The moment it's `minutes` past midnight on `day` in `timeZone`. */
function wallClock(day: string, minutes: number, timeZone: string) {
  return fromZonedTime(`${day}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00`, timeZone);
}

/** The rule's day and time, on the first matching day on or after `base`'s day. */
export function occurrenceOnOrAfter(base: Date, rule: Pick<RepeatRule, "dayOfWeek" | "timeOfDayMinutes" | "timezone">) {
  const day = formatInTimeZone(base, rule.timezone, "yyyy-MM-dd");
  const ahead = (rule.dayOfWeek - weekdayOf(day) + 7) % 7;
  return wallClock(addDays(day, ahead), rule.timeOfDayMinutes, rule.timezone);
}

/** The same wall-clock time, `weeks` weeks later, in `timeZone`. */
export function weeksLater(date: Date, weeks: number, timeZone: string) {
  const day = formatInTimeZone(date, timeZone, "yyyy-MM-dd");
  const [hours, minutes] = formatInTimeZone(date, timeZone, "HH:mm").split(":").map(Number);
  return wallClock(addDays(day, weeks * 7), hours * 60 + minutes, timeZone);
}

/**
 * When the next draft session should start, or null if it isn't due yet.
 * It follows on from the last session made from the rule (keeping that
 * one's time, in case the DM moved it), or starts from the anchor date.
 * Slots missed while nobody opened the app are skipped, not filled in.
 */
export function nextDraftStart(rule: RepeatRule, lastStartsAt: Date | null, now: Date): Date | null {
  let next = lastStartsAt
    ? weeksLater(lastStartsAt, rule.intervalWeeks, rule.timezone)
    : occurrenceOnOrAfter(rule.anchorDate, rule);
  while (next.getTime() < now.getTime()) next = weeksLater(next, rule.intervalWeeks, rule.timezone);
  return next.getTime() <= now.getTime() + rule.leadTimeDays * DAY_MS ? next : null;
}
