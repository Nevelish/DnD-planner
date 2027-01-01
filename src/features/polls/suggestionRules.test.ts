import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { answerFor, daysAfter, isoWeekday, rankSuggestions, suggestionFor, type DateSuggestion } from "./suggestionRules";

describe("the days to suggest", () => {
  test("start tomorrow and cross into a new year", () => {
    assert.deepEqual(daysAfter("2026-12-30", 3), ["2026-12-31", "2027-01-01", "2027-01-02"]);
  });

  test("weekdays run Monday 1 to Sunday 7", () => {
    assert.equal(isoWeekday("2026-12-28"), 1);
    assert.equal(isoWeekday("2027-01-03"), 7);
  });
});

describe("whether someone can make an evening", () => {
  // Friday 26 March 2027, 19:00–22:00 UTC.
  const start = new Date("2027-03-26T19:00:00Z");
  const end = new Date("2027-03-26T22:00:00Z");
  const friday = 5;
  const fridayEvenings = [{ weekday: friday, startTime: "18:00", endTime: "23:00" }];
  const base = { windows: fridayEvenings, away: false, booked: [], weekday: friday, startMinute: 19 * 60, durationMinutes: 180, start, end };

  test("free on one of their usual evenings", () => {
    assert.equal(answerFor(base), "free");
  });

  test("away beats everything", () => {
    assert.equal(answerFor({ ...base, away: true, booked: [{ start, end }] }), "away");
  });

  test("busy if booked for another session at the same time, but not one right before", () => {
    assert.equal(answerFor({ ...base, booked: [{ start: new Date("2027-03-26T21:00:00Z"), end: new Date("2027-03-26T23:00:00Z") }] }), "busy");
    assert.equal(answerFor({ ...base, booked: [{ start: new Date("2027-03-26T16:00:00Z"), end: start }] }), "free");
  });

  test("no info if they haven't said when they usually play", () => {
    assert.equal(answerFor({ ...base, windows: [] }), "unknown");
  });

  test("not usually on another day, or outside their usual hours", () => {
    assert.equal(answerFor({ ...base, weekday: 3 }), "not-usually");
    assert.equal(answerFor({ ...base, startMinute: 21 * 60 }), "not-usually"); // until midnight, past 23:00
    assert.equal(answerFor({ ...base, startMinute: 17 * 60 }), "not-usually"); // before 18:00
  });

  test('"until 23:59" means until late, so a session can run to midnight', () => {
    const late = [{ weekday: friday, startTime: "18:00", endTime: "23:59" }];
    assert.equal(answerFor({ ...base, windows: late, startMinute: 21 * 60 }), "free");
  });
});

describe("which evenings are suggested, and in what order", () => {
  const start = new Date("2027-03-26T19:00:00Z");
  const p = (answer: DateSuggestion["players"][number]["answer"], name = "Someone") => ({ name, answer });

  test("not when the DM can't make it", () => {
    for (const dm of ["away", "busy", "not-usually"] as const) assert.equal(suggestionFor(start, dm, [p("free")]), null);
    assert.ok(suggestionFor(start, "unknown", [p("free")]));
    assert.ok(suggestionFor(start, null, [p("free")]));
  });

  test("not when no player is free or might be", () => {
    assert.equal(suggestionFor(start, "free", [p("away"), p("busy"), p("not-usually")]), null);
    assert.equal(suggestionFor(start, "free", [p("unknown")])?.free, 0);
    assert.equal(suggestionFor(start, "free", [p("free"), p("free"), p("away")])?.free, 2);
  });

  test("most free first, then fewest who can't, then soonest", () => {
    const s = (day: string, ...answers: DateSuggestion["players"][number]["answer"][]) =>
      suggestionFor(new Date(`${day}T19:00:00Z`), null, answers.map((a) => p(a)))!;
    const ranked = rankSuggestions([
      s("2027-03-01", "free", "unknown", "away"),
      s("2027-03-05", "free", "free", "away"),
      s("2027-03-03", "free", "unknown", "unknown"),
      s("2027-03-02", "free", "free", "unknown"),
    ]);
    assert.deepEqual(
      ranked.map((r) => r.startsAt.slice(0, 10)),
      ["2027-03-02", "2027-03-05", "2027-03-03", "2027-03-01"],
    );
  });
});
