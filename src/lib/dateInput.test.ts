import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { readDateAndTime, readDay } from "./dateInput";

const OSLO = "Europe/Oslo";
const dec1 = new Date("2026-12-01T12:00:00Z");
const iso = (r: ReturnType<typeof readDateAndTime>) => ("date" in r ? r.date.toISOString() : r.error);

describe("a date and time typed in Discord", () => {
  test("in the ways people write them, day before month", () => {
    const expected = "2026-12-26T18:00:00.000Z"; // 19:00 in Oslo
    for (const date of ["26.12", "26/12", "26-12", "26.12.2026", "26.12.26", "2026-12-26", "26 dec", "26. desember", "dec 26", "December 26th, 2026"]) {
      assert.equal(iso(readDateAndTime(date, "19:00", OSLO, dec1)), expected, date);
    }
    for (const time of ["19:00", "19.00", "1900", "19", "7pm", "7 PM"]) {
      assert.equal(iso(readDateAndTime("26.12", time, OSLO, dec1)), expected, time);
    }
  });

  test("at that time on the group's clock, summer or winter", () => {
    assert.equal(iso(readDateAndTime("15.06.2027", "19:00", OSLO, dec1)), "2027-06-15T17:00:00.000Z");
    assert.equal(iso(readDateAndTime("15.06.2027", "19:00", "America/New_York", dec1)), "2027-06-15T23:00:00.000Z");
  });

  test("without a year, it's the next time that date comes around", () => {
    const dec27 = new Date("2026-12-27T12:00:00Z");
    assert.equal(iso(readDateAndTime("26.12", "19:00", OSLO, dec27)), "2027-12-26T18:00:00.000Z");
    // Later the same day still counts; earlier the same day doesn't.
    const dec26noon = new Date("2026-12-26T11:00:00Z");
    assert.equal(iso(readDateAndTime("26.12", "19:00", OSLO, dec26noon)), "2026-12-26T18:00:00.000Z");
    assert.equal(iso(readDateAndTime("26.12", "09:00", OSLO, dec26noon)), "2027-12-26T08:00:00.000Z");
  });

  test("29 February finds the next leap year", () => {
    assert.equal(iso(readDateAndTime("29.02", "19:00", OSLO, dec1)), "2028-02-29T18:00:00.000Z");
  });

  test("12am is midnight and 12pm is noon", () => {
    assert.equal(iso(readDateAndTime("26.12", "12am", OSLO, dec1)), "2026-12-25T23:00:00.000Z");
    assert.equal(iso(readDateAndTime("26.12", "12pm", OSLO, dec1)), "2026-12-26T11:00:00.000Z");
  });

  test("says what's wrong instead of guessing", () => {
    assert.match(iso(readDateAndTime("next friday", "19:00", OSLO, dec1)), /couldn't read that date/);
    assert.match(iso(readDateAndTime("26.12", "25:00", OSLO, dec1)), /couldn't read that time/);
    assert.match(iso(readDateAndTime("26.12", "13pm", OSLO, dec1)), /couldn't read that time/);
    assert.match(iso(readDateAndTime("26.12", "19:75", OSLO, dec1)), /couldn't read that time/);
    assert.match(iso(readDateAndTime("31.02", "19:00", OSLO, dec1)), /doesn't exist/);
    assert.match(iso(readDateAndTime("31.04.2027", "19:00", OSLO, dec1)), /doesn't exist/);
  });

  test("a time skipped when the clocks go forward isn't accepted", () => {
    assert.ok("error" in readDateAndTime("28.03.2027", "02:30", OSLO, dec1));
  });
});

describe("a day typed for away dates", () => {
  test("today and tomorrow, in English and Norwegian", () => {
    assert.deepEqual(readDay("today", "2026-12-31"), { day: "2026-12-31" });
    assert.deepEqual(readDay("Tomorrow", "2026-12-31"), { day: "2027-01-01" });
    assert.deepEqual(readDay("i morgen", "2026-12-31"), { day: "2027-01-01" });
  });

  test("without a year, the first time it comes around from today, today included", () => {
    assert.deepEqual(readDay("31.12", "2026-12-31"), { day: "2026-12-31" });
    assert.deepEqual(readDay("1.1", "2026-12-31"), { day: "2027-01-01" });
    assert.deepEqual(readDay("30.12", "2026-12-31"), { day: "2027-12-30" });
    assert.deepEqual(readDay("29.02", "2026-12-31"), { day: "2028-02-29" });
  });

  test("with a year, exactly that day, if it exists", () => {
    assert.deepEqual(readDay("5.1.2027", "2026-12-31"), { day: "2027-01-05" });
    assert.ok("error" in readDay("30.02.2027", "2026-12-31"));
    assert.ok("error" in readDay("someday", "2026-12-31"));
  });
});
