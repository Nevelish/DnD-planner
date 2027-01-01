import { test } from "node:test";
import assert from "node:assert/strict";

import { cronEvery } from "./every";

test("every five minutes on the server, every two seconds in the tests", () => {
  assert.deepEqual(cronEvery(5 * 60_000), { cron: "*/5 * * * *", precision: "minute" });
  assert.deepEqual(cronEvery(2000), { cron: "*/2 * * * * *", precision: "second" });
});

test("rounded to whole seconds, minutes or hours, and never faster than every second", () => {
  assert.deepEqual(cronEvery(90_000), { cron: "*/2 * * * *", precision: "minute" });
  assert.deepEqual(cronEvery(2 * 60 * 60_000), { cron: "0 */2 * * *", precision: "minute" });
  assert.deepEqual(cronEvery(100), { cron: "*/1 * * * * *", precision: "second" });
});
