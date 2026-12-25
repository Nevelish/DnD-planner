import { expect, test, type Page } from "@playwright/test";

import { DM, PLAYER1, campaignId, go, login, resetDatabase, sql } from "./support";

/** A campaign's game: D&D 5e (the default) or Pathfinder 2e, which changes
 * the wording (GM, ancestry) and drops D&D Beyond. */
test.describe.configure({ mode: "serial" });

let cid: string, dm: Page, percy: Page;

/** The DM/GM/Player badge next to the campaign's name. */
const roleBadge = (page: Page) => page.locator("h1 + [data-slot=badge]");
const dndBeyondField = (page: Page) => page.getByPlaceholder("https://www.dndbeyond.com/characters/12345678");

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  [dm, percy] = await Promise.all([login(browser, DM), login(browser, PLAYER1)]);
});

test.afterAll(async () => {
  await Promise.all([dm, percy].map((p) => p?.context().close()));
});

test("a D&D campaign looks as it always has", async () => {
  expect(sql(`SELECT "gameSystem" FROM "Campaign" WHERE id = '${cid}'`)).toBe("DND5E");
  await go(dm, `/campaigns/${cid}`);
  await expect(roleBadge(dm)).toHaveText("DM");

  await go(percy, `/campaigns/${cid}/roster`);
  await expect(dndBeyondField(percy)).toBeVisible();
  await percy.getByRole("button", { name: "Edit" }).click();
  await expect(percy.getByLabel("Race (optional)")).toHaveValue("Half-Elf");
  await expect(percy.getByText("Visible to the DM and the rest of the party.")).toBeVisible();
  await percy.keyboard.press("Escape");
});

test("the DM switches the campaign to Pathfinder 2e, and it says GM and ancestry", async () => {
  await go(dm, `/campaigns/${cid}/settings`);
  await expect(dm.getByLabel("Game")).toHaveValue("DND5E");
  await dm.getByLabel("Game").selectOption({ label: "Pathfinder 2e" });
  await dm.getByRole("button", { name: "Save changes" }).click();
  await expect(dm.getByText("Campaign updated.")).toBeVisible();
  expect(sql(`SELECT "gameSystem" FROM "Campaign" WHERE id = '${cid}'`)).toBe("PF2E");

  await go(dm, `/campaigns/${cid}/notes`);
  await expect(roleBadge(dm)).toHaveText("GM");
  await expect(dm.getByRole("navigation", { name: "Notebooks" }).getByRole("link")).toHaveText([
    "GM notebook",
    "Party notebook",
    "Pictures",
    "Trash",
  ]);
  await go(dm, `/campaigns/${cid}/members`);
  await expect(dm.getByRole("listitem").filter({ hasText: "Dana the DM" })).toContainText("GM");
  await go(dm, "/dashboard");
  await expect(dm.getByRole("link", { name: /Curse of the Crimson Throne/ })).toContainText("GM");
  await go(dm, "/campaigns");
  await expect(dm.getByRole("link", { name: /Curse of the Crimson Throne/ })).toContainText("GM");

  // Players see it too, and the roster drops D&D Beyond.
  await go(percy, `/campaigns/${cid}/requests`);
  await expect(roleBadge(percy)).toHaveText("Player");
  await expect(percy.getByText("Ask the GM", { exact: true })).toBeVisible();
  await expect(percy.getByRole("button", { name: "Send to the GM" })).toBeVisible();
  await go(percy, `/campaigns/${cid}/roster`);
  await expect(percy.getByText("Level 4 Half-Elf Ranger · played by Percy Player")).toBeVisible();
  await expect(dndBeyondField(percy)).toHaveCount(0);
  await expect(percy.getByText("D&D Beyond")).toHaveCount(0);
  await percy.getByRole("button", { name: "Edit" }).click();
  await expect(percy.getByLabel("Ancestry (optional)")).toHaveValue("Half-Elf");
  await expect(percy.getByText("Visible to the GM and the rest of the party.")).toBeVisible();
});

test("a D&D Beyond link isn't taken outside D&D, even from a page opened before the switch", async () => {
  sql(`UPDATE "Campaign" SET "gameSystem" = 'DND5E' WHERE id = '${cid}'`);
  await go(percy, `/campaigns/${cid}/roster`);
  await expect(dndBeyondField(percy)).toBeVisible();
  sql(`UPDATE "Campaign" SET "gameSystem" = 'PF2E' WHERE id = '${cid}'`);
  await dndBeyondField(percy).fill("https://www.dndbeyond.com/characters/12345678");
  await percy.getByRole("button", { name: "Link" }).click();
  // The campaign is Pathfinder now, so it's read as a Pathbuilder ID, which it isn't.
  await expect(percy.getByText("That doesn't look like a Pathbuilder build ID.", { exact: false })).toBeVisible();
  expect(sql(`SELECT count(*) FROM "Character" WHERE "sheetUrl" IS NOT NULL`)).toBe("0");
});

test("a new campaign can be Pathfinder from the start", async () => {
  await go(dm, "/campaigns/new");
  await dm.getByLabel("Campaign name").fill("Abomination Vaults");
  await dm.getByLabel("Game").selectOption({ label: "Pathfinder 2e" });
  await dm.getByRole("button", { name: "Create campaign" }).click();
  await expect(dm.getByRole("heading", { name: "Abomination Vaults" })).toBeVisible();
  await expect(roleBadge(dm)).toHaveText("GM");
  expect(sql(`SELECT "gameSystem" FROM "Campaign" WHERE name = 'Abomination Vaults'`)).toBe("PF2E");
});
