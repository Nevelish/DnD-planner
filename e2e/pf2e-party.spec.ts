import { expect, test, type Page } from "@playwright/test";

import { DM, PLAYER1, PLAYER2, campaignId, go, login, resetDatabase, sql, tamper } from "./support";

/** Pathfinder campaigns: Hero Points on the roster, and the GM's party
 * overview worked out from the players' Pathbuilder builds. */
test.describe.configure({ mode: "serial" });

let cid: string, gm: Page, percy: Page, rin: Page;

/** A level 5 build in Pathbuilder's export format (as in Pathmuncher's sample
 * exports), with a Stealth item bonus and a Lore. */
const build = {
  name: "Thistle Ironwood",
  class: "Fighter",
  level: 5,
  ancestry: "Elf",
  heritage: "Woodland Elf",
  background: "Scout",
  keyability: "str",
  languages: ["Common", "Elven", "Sylvan"],
  abilities: { str: 18, dex: 10, con: 16, int: 16, wis: 16, cha: 10, breakdown: {} },
  attributes: { ancestryhp: 8, classhp: 10, bonushp: 2, bonushpPerLevel: 0, speed: 25, speedBonus: 5 },
  proficiencies: {
    classDC: 2, perception: 4, fortitude: 4, reflex: 4, will: 4,
    acrobatics: 2, arcana: 0, athletics: 4, crafting: 0, deception: 0, diplomacy: 0, intimidation: 0, medicine: 0,
    nature: 2, occultism: 0, performance: 0, religion: 0, society: 0, stealth: 2, survival: 4, thievery: 0,
  },
  mods: { Stealth: { "Item Bonus": 1 } },
  lores: [["Warfare", 2]],
  feats: [["Shield Block", null, "Awarded Feat", 1]],
  acTotal: { acProfBonus: 7, acAbilityBonus: 0, acItemBonus: 6, acTotal: 23, shieldBonus: null },
};

const card = (page: Page, player: string) => page.locator('[data-slot="card"]', { hasText: `played by ${player}` });
const pips = (page: Page, player: string) => card(page, player).getByRole("img", { name: /Hero Points/ });

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  [gm, percy, rin] = await Promise.all([login(browser, DM), login(browser, PLAYER1), login(browser, PLAYER2)]);
});

test.afterAll(async () => {
  await Promise.all([gm, percy, rin].map((p) => p?.context().close()));
});

test("a D&D campaign has no Hero Points or party overview", async () => {
  await go(gm, `/campaigns/${cid}/roster`);
  await expect(gm.getByText("Rin Shadowstep")).toBeVisible();
  await expect(gm.getByText("Hero Points")).toHaveCount(0);
  await expect(gm.getByText("Party overview")).toHaveCount(0);
});

test("the GM sees the party's numbers, worked out from Pathbuilder", async () => {
  sql(`UPDATE "Campaign" SET "gameSystem" = 'PF2E' WHERE id = '${cid}'`);
  sql(
    `UPDATE "Character" SET "sheetSource" = 'PATHBUILDER', "sheetSyncStatus" = 'SUCCESS', level = 5,
     "sheetSnapshot" = '${JSON.stringify(build)}'::jsonb WHERE name = 'Thistle Ironwood'`,
  );
  await go(gm, `/campaigns/${cid}/roster`);
  await expect(gm.getByText("Party overview")).toBeVisible();

  // Level, XP, HP (8 + 2 + (10 + 3) × 5), AC, Perception and saves (attribute + rank + level),
  // class DC (10 + 4 + 2 + 5), Speed (with its bonus), Hero Points (none yet).
  const row = gm.getByRole("table", { name: "Party at a glance" }).getByRole("row", { name: /Thistle Ironwood/ });
  await expect(row.getByRole("cell")).toHaveText(["5", "0", "75", "23", "E+12", "E+12", "E+9", "E+12", "21", "30 ft", ""]);

  const skills = gm.getByRole("table", { name: "Skills" });
  await expect(skills.getByRole("row", { name: /^Athletics/ }).getByRole("cell")).toHaveText(["E+13"]);
  await expect(skills.getByRole("row", { name: /^Stealth/ }).getByRole("cell")).toHaveText(["T+8"]); // with the item bonus
  await expect(skills.getByRole("row", { name: /^Thievery/ })).toContainText("nobody trained");
  await expect(skills.getByRole("row", { name: /^Thievery/ }).getByRole("cell")).toHaveText(["U+0"]);
  await expect(skills.getByRole("row", { name: /^Survival/ })).not.toContainText("nobody trained");

  await expect(gm.getByText("Warfare Lore: Thistle Ironwood T+10")).toBeVisible();
  await expect(gm.getByText("Elven: Thistle Ironwood")).toBeVisible();
  // Rin hasn't linked a build, so isn't in the numbers.
  await expect(gm.getByText("Not linked to Pathbuilder, so not shown: Rin Shadowstep.")).toBeVisible();

  // Players don't see it.
  await go(percy, `/campaigns/${cid}/roster`);
  await expect(card(percy, "Percy Player")).toBeVisible();
  await expect(percy.getByText("Party overview")).toHaveCount(0);
});

test("the GM gives Hero Points, up to 3, and players spend their own", async () => {
  await go(gm, `/campaigns/${cid}/roster`);
  await expect(pips(gm, "Percy Player")).toHaveAccessibleName("0 of 3 Hero Points");
  const give = card(gm, "Percy Player").getByRole("button", { name: "Give a Hero Point" });
  for (const n of [1, 2, 3]) {
    await give.click();
    await expect(pips(gm, "Percy Player")).toHaveAccessibleName(`${n} of 3 Hero Points`);
  }
  await expect(give).toBeDisabled();
  expect(sql(`SELECT "heroPoints" FROM "Character" WHERE name = 'Thistle Ironwood'`)).toBe("3");

  // Percy can spend their own, but not give any, or touch Rin's.
  await go(percy, `/campaigns/${cid}/roster`);
  await expect(pips(percy, "Percy Player")).toHaveAccessibleName("3 of 3 Hero Points");
  await expect(percy.getByRole("button", { name: "Give a Hero Point" })).toHaveCount(0);
  await expect(card(percy, "Rin Rogue").getByRole("button")).toHaveCount(0);
  await card(percy, "Percy Player").getByRole("button", { name: "Spend one" }).click();
  await expect(percy.getByText("Hero Point spent.")).toBeVisible();
  await expect(pips(percy, "Percy Player")).toHaveAccessibleName("2 of 3 Hero Points");

  // A forged request can't spend Rin's instead.
  sql(`UPDATE "Character" SET "heroPoints" = 2 WHERE name = 'Rin Shadowstep'`);
  const own = sql(`SELECT id FROM "Character" WHERE name = 'Thistle Ironwood'`);
  const rins = sql(`SELECT id FROM "Character" WHERE name = 'Rin Shadowstep'`);
  const swapped = await tamper(percy, own, rins, () => card(percy, "Percy Player").getByRole("button", { name: "Spend one" }).click());
  expect(swapped).toBe(true);
  await expect(percy.getByText("Only the GM gives Hero Points. You can spend your own.")).toBeVisible();
  expect(sql(`SELECT "heroPoints" FROM "Character" WHERE name = 'Rin Shadowstep'`)).toBe("2");
  sql(`UPDATE "Character" SET "heroPoints" = 0 WHERE name = 'Rin Shadowstep'`);

  // Rin has none to spend.
  await go(rin, `/campaigns/${cid}/roster`);
  await expect(card(rin, "Rin Rogue").getByRole("button", { name: "Spend one" })).toBeDisabled();
});

test("at the start of a session, everyone goes back to 1 Hero Point", async () => {
  await go(gm, `/campaigns/${cid}/roster`);
  await gm.getByRole("button", { name: "New session: everyone to 1 Hero Point" }).click();
  await expect(gm.getByText("Everyone has 1 Hero Point.")).toBeVisible();
  await expect(pips(gm, "Percy Player")).toHaveAccessibleName("1 of 3 Hero Points");
  await expect(pips(gm, "Rin Rogue")).toHaveAccessibleName("1 of 3 Hero Points");
  expect(sql(`SELECT string_agg("heroPoints"::text, ',') FROM "Character"`)).toBe("1,1");
});

test("on a phone, the overview scrolls inside its card, not the page", async () => {
  await gm.setViewportSize({ width: 390, height: 844 });
  await go(gm, `/campaigns/${cid}/roster`);
  await expect(gm.getByText("Party overview")).toBeVisible();
  expect(await gm.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
