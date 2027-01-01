import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { GAME_SYSTEMS, GAME_SYSTEM_IDS, isGameSystem, termsFor } from "./gameSystem";

describe("game systems", () => {
  test("a campaign with no game set is D&D", () => {
    assert.equal(termsFor(null), GAME_SYSTEMS.DND5E);
    assert.equal(termsFor(undefined).gm, "DM");
  });

  test("Pathfinder says GM, tracks XP and Hero Points, and gets the party overview", () => {
    const pf = termsFor("PF2E");
    assert.equal(pf.gm, "GM");
    assert.equal(pf.xp?.perLevel, 1000);
    assert.ok(pf.heroPoints);
    assert.ok(pf.partyOverview);
  });

  test("only known games are accepted", () => {
    assert.deepEqual(GAME_SYSTEM_IDS, ["DND5E", "PF2E"]);
    assert.ok(isGameSystem("PF2E"));
    assert.ok(!isGameSystem("GURPS"));
    assert.ok(!isGameSystem("toString"));
  });

  test("every game is complete", () => {
    for (const id of GAME_SYSTEM_IDS) {
      const game = GAME_SYSTEMS[id];
      assert.ok(game.label && game.gm && game.ancestry && game.sheet.name, id);
      // Awarding XP lives in the party overview, so XP rules need it.
      if (game.xp) assert.ok(game.partyOverview, `${id}: XP needs the party overview`);
      for (const p of game.xp?.presets ?? []) assert.ok(p.amount > 0 && p.label, id);
    }
  });
});
