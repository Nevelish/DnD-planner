import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { TryAgainLater, currentJob, retryLaterIfInJob, runAsJob, worthRetrying } from "./retry";

describe("which failures are worth another try", () => {
  test("a service that's down, busy, or slow", () => {
    for (const status of [500, 502, 503, 504, 429, 408]) assert.ok(worthRetrying(status), String(status));
  });

  test("not one that will fail the same way next time", () => {
    for (const status of [400, 401, 403, 404, 410, 413]) assert.ok(!worthRetrying(status), String(status));
  });
});

describe("asking for a retry", () => {
  test("inside a job, it throws so the queue tries the job again", async () => {
    await assert.rejects(
      runAsJob("discord.notify", async () => retryLaterIfInJob("Discord answered 503")),
      (e) => e instanceof TryAgainLater && e.message === "Discord answered 503",
    );
  });

  test("outside one (a button in Discord, a test message), the caller just carries on", () => {
    assert.equal(currentJob(), null);
    assert.doesNotThrow(() => retryLaterIfInJob("Discord answered 503"));
  });

  test("knows which job it's in, through awaits, and jobs running side by side don't mix", async () => {
    const seen: (string | null)[] = [];
    const job = (name: string, ms: number) =>
      runAsJob(name, async () => {
        await new Promise((r) => setTimeout(r, ms));
        seen.push(currentJob());
      });
    await Promise.all([job("push.device", 20), job("discord.notify", 5)]);
    assert.deepEqual(seen, ["discord.notify", "push.device"]);
    assert.equal(currentJob(), null);
  });
});
