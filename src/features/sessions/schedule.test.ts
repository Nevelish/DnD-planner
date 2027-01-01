import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { formatInTimeZone } from "date-fns-tz";

import { nextDraftStart, occurrenceOnOrAfter, weeksLater, type RepeatRule } from "./schedule";

// Every test runs as if the server were in each of these timezones: the
// schedule follows the group's clock, never the server's.
const SERVER_ZONES = ["UTC", "Europe/Oslo", "America/New_York", "Asia/Tokyo"];
const OSLO = "Europe/Oslo";

function onEveryServer(name: string, check: () => void) {
  test(name, () => {
    const before = process.env.TZ;
    try {
      for (const zone of SERVER_ZONES) {
        process.env.TZ = zone;
        check();
      }
    } finally {
      process.env.TZ = before;
    }
  });
}

const at = (iso: string) => new Date(iso);
const inOslo = (d: Date | null) => (d ? formatInTimeZone(d, OSLO, "EEE yyyy-MM-dd HH:mm") : null);

// Every Tuesday at 19:00 in Oslo, drafted a week ahead.
const tuesdays: RepeatRule = {
  intervalWeeks: 1,
  dayOfWeek: 2,
  timeOfDayMinutes: 19 * 60,
  timezone: OSLO,
  anchorDate: at("2026-10-01T10:00:00Z"), // a Thursday
  leadTimeDays: 7,
};

describe("the first session of a schedule", () => {
  onEveryServer("is the first matching day on or after the anchor", () => {
    assert.equal(inOslo(occurrenceOnOrAfter(tuesdays.anchorDate, tuesdays)), "Tue 2026-10-06 19:00");
  });

  onEveryServer("can be the anchor day itself, even if it's later that day", () => {
    assert.equal(inOslo(occurrenceOnOrAfter(at("2026-10-06T05:00:00Z"), tuesdays)), "Tue 2026-10-06 19:00");
  });

  onEveryServer("counts days on the group's clock, not UTC's", () => {
    // 23:30 on Monday in UTC is already 01:30 on Tuesday in Oslo.
    assert.equal(inOslo(occurrenceOnOrAfter(at("2026-10-05T23:30:00Z"), tuesdays)), "Tue 2026-10-06 19:00");
  });
});

describe("a week later", () => {
  onEveryServer("is still 19:00 after the clocks go back in October", () => {
    const before = at("2026-10-20T17:00:00Z"); // 19:00 summer time
    assert.equal(inOslo(weeksLater(before, 1, OSLO)), "Tue 2026-10-27 19:00");
    assert.deepEqual(weeksLater(before, 1, OSLO), at("2026-10-27T18:00:00Z"));
  });

  onEveryServer("is still 19:00 after the clocks go forward in March", () => {
    const before = at("2026-03-24T18:00:00Z"); // 19:00 winter time
    assert.equal(inOslo(weeksLater(before, 1, OSLO)), "Tue 2026-03-31 19:00");
  });

  onEveryServer("crosses a new year", () => {
    assert.equal(inOslo(weeksLater(at("2026-12-29T18:00:00Z"), 2, OSLO)), "Tue 2027-01-12 19:00");
  });
});

describe("the next draft", () => {
  onEveryServer("starts the schedule once the first session is within the lead time", () => {
    assert.equal(inOslo(nextDraftStart(tuesdays, null, at("2026-10-01T10:00:00Z"))), "Tue 2026-10-06 19:00");
    assert.equal(nextDraftStart({ ...tuesdays, leadTimeDays: 3 }, null, at("2026-10-01T10:00:00Z")), null);
  });

  onEveryServer("follows on from the last session, keeping its time if the DM moved it", () => {
    const now = at("2026-10-21T12:00:00Z");
    assert.equal(inOslo(nextDraftStart(tuesdays, at("2026-10-20T17:00:00Z"), now)), "Tue 2026-10-27 19:00");
    assert.equal(inOslo(nextDraftStart(tuesdays, at("2026-10-20T18:00:00Z"), now)), "Tue 2026-10-27 20:00");
  });

  onEveryServer("skips slots nobody was around for, instead of filling them in", () => {
    const now = at("2026-10-21T12:00:00Z");
    assert.equal(inOslo(nextDraftStart(tuesdays, at("2026-09-01T17:00:00Z"), now)), "Tue 2026-10-27 19:00");
  });

  onEveryServer("every other week", () => {
    const fortnightly = { ...tuesdays, intervalWeeks: 2, leadTimeDays: 14 };
    assert.equal(inOslo(nextDraftStart(fortnightly, at("2026-10-20T17:00:00Z"), at("2026-10-21T12:00:00Z"))), "Tue 2026-11-03 19:00");
  });

  onEveryServer("isn't made before the lead time, and is made right at it", () => {
    const last = at("2026-10-13T17:00:00Z");
    const next = at("2026-10-20T17:00:00Z");
    const leadTime = 7 * 24 * 60 * 60_000;
    assert.equal(nextDraftStart(tuesdays, last, new Date(next.getTime() - leadTime - 1)), null);
    assert.deepEqual(nextDraftStart(tuesdays, last, new Date(next.getTime() - leadTime)), next);
  });
});
