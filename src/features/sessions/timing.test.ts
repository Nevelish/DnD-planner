import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { DEFAULT_SESSION_MINUTES, hasEnded, overlaps, sessionEnd, sessionMinutes, span } from "./timing";

const at = (iso: string) => new Date(iso);

describe("a session's length", () => {
  test("is three hours unless set", () => {
    assert.equal(DEFAULT_SESSION_MINUTES, 180);
    assert.equal(sessionMinutes({ durationMinutes: null }), 180);
    assert.equal(sessionMinutes({ durationMinutes: 240 }), 240);
  });

  test("ends that long after it starts", () => {
    assert.deepEqual(sessionEnd({ startsAt: at("2026-12-26T18:00:00Z"), durationMinutes: null }), at("2026-12-26T21:00:00Z"));
    assert.deepEqual(sessionEnd({ startsAt: at("2026-12-26T18:00:00Z"), durationMinutes: 90 }), at("2026-12-26T19:30:00Z"));
  });

  test("is over exactly at its end, not a moment before", () => {
    const session = { startsAt: at("2026-12-26T18:00:00Z"), durationMinutes: 180 };
    assert.ok(!hasEnded(session, at("2026-12-26T20:59:59.999Z")));
    assert.ok(hasEnded(session, at("2026-12-26T21:00:00Z")));
  });
});

describe("overlapping sessions", () => {
  const evening = span({ startsAt: at("2026-12-26T18:00:00Z"), durationMinutes: 180 }); // 18–21

  test("overlap when either starts before the other ends", () => {
    assert.ok(overlaps(evening, { start: at("2026-12-26T20:00:00Z"), end: at("2026-12-26T23:00:00Z") }));
    assert.ok(overlaps(evening, { start: at("2026-12-26T16:00:00Z"), end: at("2026-12-26T18:30:00Z") }));
    assert.ok(overlaps(evening, { start: at("2026-12-26T19:00:00Z"), end: at("2026-12-26T20:00:00Z") })); // inside
  });

  test("back to back doesn't count", () => {
    assert.ok(!overlaps(evening, { start: at("2026-12-26T21:00:00Z"), end: at("2026-12-27T00:00:00Z") }));
    assert.ok(!overlaps(evening, { start: at("2026-12-26T15:00:00Z"), end: at("2026-12-26T18:00:00Z") }));
  });
});
