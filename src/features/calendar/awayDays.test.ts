import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { awayName, awayOn, formatDayRange } from "./awayDays";
import { describeAvailability, minutesOf } from "./availabilityDays";

describe("away dates", () => {
  const ranges = [
    { name: "Rin", startsOn: "2026-12-20", endsOn: "2026-12-27", note: "holiday" },
    { name: "Percy", startsOn: "2026-12-27", endsOn: "2026-12-27", note: null },
  ];

  test("include their first and last day", () => {
    assert.deepEqual(awayOn(ranges, "2026-12-19").map((r) => r.name), []);
    assert.deepEqual(awayOn(ranges, "2026-12-20").map((r) => r.name), ["Rin"]);
    assert.deepEqual(awayOn(ranges, "2026-12-27").map((r) => r.name), ["Rin", "Percy"]);
    assert.deepEqual(awayOn(ranges, "2026-12-28").map((r) => r.name), []);
  });

  test("ignore anything that isn't a day", () => {
    assert.deepEqual(awayOn(ranges, "2026-12-27T19:00"), []);
    assert.deepEqual(awayOn(ranges, ""), []);
  });

  test("show the reason with the name", () => {
    assert.equal(awayName(ranges[0]), "Rin (holiday)");
    assert.equal(awayName(ranges[1]), "Percy");
  });
});

describe("a range of days, in words", () => {
  const opts = { currentYear: 2026 };

  test("one day, within a month, across months and across years", () => {
    assert.equal(formatDayRange("2026-12-24", "2026-12-24", opts), "24 December");
    assert.equal(formatDayRange("2026-12-20", "2026-12-27", opts), "20–27 December");
    assert.equal(formatDayRange("2026-11-28", "2026-12-02", opts), "28 November – 2 December");
    assert.equal(formatDayRange("2026-12-30", "2027-01-02", opts), "30 December 2026 – 2 January 2027");
  });

  test("the year only when it isn't this year", () => {
    assert.equal(formatDayRange("2027-07-01", "2027-07-14", opts), "1–14 July 2027");
  });

  test("month first for people who read dates that way", () => {
    const us = { ...opts, monthFirst: true };
    assert.equal(formatDayRange("2026-12-20", "2026-12-27", us), "December 20–27");
    assert.equal(formatDayRange("2026-11-28", "2026-12-02", us), "November 28 – December 2");
  });
});

describe("usual availability", () => {
  test("times as minutes after midnight, up to 24:00", () => {
    assert.equal(minutesOf("19:30"), 1170);
    assert.equal(minutesOf("00:00"), 0);
    assert.equal(minutesOf("24:00"), 1440);
    for (const bad of ["24:01", "19:60", "7:00", "7pm", ""]) assert.equal(minutesOf(bad), null, bad);
  });

  test("described Monday first, whatever order they were saved in", () => {
    assert.equal(
      describeAvailability([
        { weekday: 6, startTime: "12:00", endTime: "23:59" },
        { weekday: 5, startTime: "18:00", endTime: "23:00" },
      ]),
      "Fri 18:00–23:00, Sat 12:00–23:59",
    );
    assert.equal(describeAvailability([]), "");
  });
});
