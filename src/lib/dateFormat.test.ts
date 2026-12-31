import { describe, test } from "node:test";
import assert from "node:assert/strict";

import {
  formatCompactDateTimeForUser,
  formatDateOnlyForUser,
  formatSessionDateTimeForUser,
  formatSessionDateTimeInTimeZone,
  weekStartsOnForUser,
  type DateTimePrefs,
} from "./dateFormat";

const saturdayEvening = new Date("2026-12-26T18:00:00Z");
const norwegian: DateTimePrefs = { timeFormat: "HOUR_24", dateFormat: "DMY", timeZone: "Europe/Oslo" };
const american: DateTimePrefs = { timeFormat: "HOUR_12", dateFormat: "MDY", timeZone: "America/New_York" };

describe("dates as each person reads them", () => {
  test("day first and a 24-hour clock, or month first and am/pm", () => {
    assert.equal(formatSessionDateTimeForUser(saturdayEvening, norwegian), "Saturday 26 December at 19:00");
    assert.equal(formatSessionDateTimeForUser(saturdayEvening, american), "Saturday December 26 at 1:00 PM");
  });

  test("short and date-only forms", () => {
    assert.equal(formatCompactDateTimeForUser(saturdayEvening, norwegian), "26 Dec at 19:00");
    assert.equal(formatCompactDateTimeForUser(saturdayEvening, american), "Dec 26 at 1:00 PM");
    assert.equal(formatDateOnlyForUser(saturdayEvening, norwegian), "26 December 2026");
    assert.equal(formatDateOnlyForUser(saturdayEvening, american), "December 26, 2026");
  });

  test("in their own timezone, even when that's another day", () => {
    const lateInOslo = new Date("2026-12-26T23:30:00Z");
    assert.equal(formatSessionDateTimeForUser(lateInOslo, norwegian), "Sunday 27 December at 00:30");
    assert.equal(formatSessionDateTimeForUser(lateInOslo, american), "Saturday December 26 at 6:30 PM");
  });

  test("the week starts on Monday day-first, Sunday month-first", () => {
    assert.equal(weekStartsOnForUser(norwegian), 1);
    assert.equal(weekStartsOnForUser(american), 0);
  });
});

test("text shared with everyone (Discord, notifications) is in one fixed style", () => {
  assert.equal(formatSessionDateTimeInTimeZone(saturdayEvening, "Europe/Oslo"), "Saturday 26 December at 19:00");
});
