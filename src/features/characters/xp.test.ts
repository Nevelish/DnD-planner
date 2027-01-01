import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { MAX_XP_AWARD, XP_PER_LEVEL, readXpAmount, readyToLevel, xpAfterLevelChange, xpAwardMessage } from "./xp";

describe("levelling up", () => {
  test("happens at 1000 XP", () => {
    assert.equal(XP_PER_LEVEL, 1000);
    assert.ok(!readyToLevel(999));
    assert.ok(readyToLevel(1000));
    assert.ok(readyToLevel(1450));
  });

  test("spends 1000 XP per level gained and keeps what's over", () => {
    assert.equal(xpAfterLevelChange(1050, 3, 4), 50);
    assert.equal(xpAfterLevelChange(2500, 3, 5), 500);
  });

  test("never leaves a character below 0 XP", () => {
    assert.equal(xpAfterLevelChange(800, 3, 4), 0);
  });

  test("keeps XP when the level stays or goes down (a fix in Pathbuilder)", () => {
    assert.equal(xpAfterLevelChange(400, 3, 3), 400);
    assert.equal(xpAfterLevelChange(400, 4, 3), 400);
  });
});

describe("an XP award", () => {
  test("is a whole number from 1 to 5000", () => {
    assert.deepEqual(readXpAmount(80), { amount: 80 });
    assert.deepEqual(readXpAmount("30"), { amount: 30 });
    assert.deepEqual(readXpAmount(MAX_XP_AWARD), { amount: 5000 });
    for (const bad of [0, -10, 1.5, 5001, "lots", null, undefined]) {
      assert.ok("error" in readXpAmount(bad), String(bad));
    }
  });

  test("tells the party how close everyone is", () => {
    const message = xpAwardMessage(80, "Cleared the first floor", [
      { name: "Thistle", xp: 80 },
      { name: "Rin", xp: 480 },
    ]);
    assert.deepEqual(message, {
      title: "+80 XP: Cleared the first floor",
      body: "Thistle: 80 / 1000 XP, Rin: 480 / 1000 XP",
    });
  });

  test("names whoever can level up, and how", () => {
    const message = xpAwardMessage(80, null, [
      { name: "Thistle", xp: 1040 },
      { name: "Rin", xp: 480 },
    ]);
    assert.equal(message.title, "+80 XP");
    assert.equal(message.body, "Ready to level up: Thistle! Level up in Pathbuilder, then press Sync on the roster.");
  });
});
