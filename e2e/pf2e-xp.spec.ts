import { expect, test, type Page } from "@playwright/test";

import { DM, PLAYER1, PLAYER2, campaignId, go, login, resetDatabase, sql, userId } from "./support";

/** Pathfinder XP: the GM awards it (for a session, to some or all of the
 * party), players see it on their cards and are told, levelling up spends
 * 1000, and a mistaken award can be taken back. */
test.describe.configure({ mode: "serial" });

let cid: string, gm: Page, percy: Page;

const card = (page: Page, player: string) => page.locator('[data-slot="card"]', { hasText: `played by ${player}` });
const xpOf = (name: string) => sql(`SELECT xp FROM "Character" WHERE name = '${name}'`);
const notes = () =>
  sql(`SELECT string_agg(u.name || ': ' || n.title || ' | ' || coalesce(n.body, ''), E'\\n' ORDER BY u.name)
       FROM "Notification" n JOIN "User" u ON u.id = n."recipientId" WHERE n.type = 'XP_AWARDED'`);

/** Opens Award XP and fills it in; `only` unticks everyone else. */
async function award(amount: string, reason: string, only?: string) {
  await go(gm, `/campaigns/${cid}/roster`);
  await gm.getByRole("button", { name: "Award XP" }).click();
  const dialog = gm.getByRole("dialog");
  await dialog.getByLabel("XP", { exact: true }).fill(amount);
  await dialog.getByLabel("For (optional)").fill(reason);
  if (only) {
    for (const box of await dialog.getByRole("checkbox").all()) {
      const name = (await box.locator("..").innerText()).trim();
      if (!name.startsWith(only)) await box.uncheck();
    }
  }
  await dialog.getByRole("button", { name: "Give XP" }).click();
  await expect(gm.getByText(`Gave ${amount} XP.`)).toBeVisible();
}

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  sql(`UPDATE "Campaign" SET "gameSystem" = 'PF2E' WHERE id = '${cid}'`);
  // A played session Percy came to and Rin didn't.
  sql(`INSERT INTO "SessionProposal" (id, "campaignId", "proposedById", title, "startsAt", status, "updatedAt")
       VALUES ('played', '${cid}', '${userId(DM)}', 'The Gauntlight', now() - interval '3 days', 'COMPLETED', now())`);
  sql(`INSERT INTO "Rsvp" (id, "sessionProposalId", "memberId", status, "respondedAt", "updatedAt")
       SELECT 'r_percy', 'played', m.id, 'YES', now(), now() FROM "CampaignMember" m WHERE m."userId" = '${userId(PLAYER1)}'`);
  [gm, percy] = await Promise.all([login(browser, DM), login(browser, PLAYER1)]);
});

test.afterAll(async () => {
  await Promise.all([gm, percy].map((p) => p?.context().close()));
});

test("the GM awards XP for a session, and the party is told", async () => {
  await go(gm, `/campaigns/${cid}/roster`);
  await gm.getByRole("button", { name: "Award XP" }).click();
  const dialog = gm.getByRole("dialog");
  // The last played session is picked, and who missed it is marked (but still ticked).
  await expect(dialog.getByLabel("Session", { exact: true })).toHaveValue("played");
  await expect(dialog.getByLabel("Session", { exact: true }).locator("option:checked")).toContainText("The Gauntlight");
  await expect(dialog.getByRole("checkbox", { name: "Rin Shadowstep (wasn't at this session)" })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: "Thistle Ironwood", exact: true })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(2);

  await dialog.getByRole("button", { name: "Major 80" }).click();
  await expect(dialog.getByLabel("XP", { exact: true })).toHaveValue("80");
  await dialog.getByLabel("For (optional)").fill("Cleared the first floor");
  await dialog.getByRole("button", { name: "Give XP" }).click();
  await expect(gm.getByText("Gave 80 XP.")).toBeVisible();

  expect([xpOf("Thistle Ironwood"), xpOf("Rin Shadowstep")]).toEqual(["80", "80"]);
  await expect(card(gm, "Percy Player")).toContainText("80 / 1000");
  await expect(gm.getByText("+80Cleared the first floorThe Gauntlight")).toBeVisible();
  await expect(gm.locator("li", { hasText: "Cleared the first floor" })).toContainText("everyone");
  expect(sql(`SELECT "sessionProposalId" FROM "XpAward"`)).toBe("played");

  expect(notes()).toBe(
    "Percy Player: +80 XP: Cleared the first floor | Thistle Ironwood: 80 / 1000 XP, Rin Shadowstep: 80 / 1000 XP\n" +
      "Rin Rogue: +80 XP: Cleared the first floor | Thistle Ironwood: 80 / 1000 XP, Rin Shadowstep: 80 / 1000 XP",
  );

  // Players see their XP, but no overview or Award XP.
  await go(percy, `/campaigns/${cid}/roster`);
  await expect(card(percy, "Percy Player")).toContainText("80 / 1000");
  await expect(percy.getByRole("button", { name: "Award XP" })).toHaveCount(0);
});

test("reaching 1000 XP: ready to level up, and levelling up spends 1000", async () => {
  sql(`DELETE FROM "Notification"`);
  await award("950", "Found the Seugathi's notes", "Thistle");
  expect([xpOf("Thistle Ironwood"), xpOf("Rin Shadowstep")]).toEqual(["1030", "80"]);
  expect(notes()).toBe(
    "Percy Player: +950 XP: Found the Seugathi's notes | Ready to level up: Thistle Ironwood! Level up in Pathbuilder, then press Sync on the roster.",
  );
  await expect(gm.locator("li", { hasText: "Found the Seugathi's notes" })).toContainText("Thistle Ironwood");

  await go(percy, `/campaigns/${cid}/roster`);
  const mine = card(percy, "Percy Player");
  await expect(mine.getByText("Ready to level up")).toBeVisible();
  await expect(mine.getByText("Level up, then change your level with Edit", { exact: false })).toBeVisible();

  // Percy levels up by hand (4 → 5): the 1000 comes off.
  await mine.getByRole("button", { name: "Edit" }).click();
  await percy.getByRole("spinbutton", { name: "Level" }).fill("5");
  await percy.getByRole("button", { name: "Save" }).click();
  await expect(mine).toContainText("Level 5");
  await expect(mine).toContainText("30 / 1000");
  await expect(mine.getByText("Ready to level up")).toHaveCount(0);
  expect(xpOf("Thistle Ironwood")).toBe("30");
});

test("the GM takes back an award given by mistake", async () => {
  await go(gm, `/campaigns/${cid}/roster`);
  await gm.locator("li", { hasText: "Found the Seugathi's notes" }).getByRole("button", { name: "Undo" }).click();
  await expect(gm.getByText("XP taken back.")).toBeVisible();
  await expect(gm.getByText("Found the Seugathi's notes")).toHaveCount(0);
  // Never below 0, and Rin's XP is untouched.
  expect([xpOf("Thistle Ironwood"), xpOf("Rin Shadowstep")]).toEqual(["0", "80"]);
  expect(sql(`SELECT count(*) FROM "XpAward"`)).toBe("1");
});

test("a D&D campaign has no XP", async () => {
  sql(`UPDATE "Campaign" SET "gameSystem" = 'DND5E' WHERE id = '${cid}'`);
  await go(gm, `/campaigns/${cid}/roster`);
  await expect(gm.getByText("Rin Shadowstep")).toBeVisible();
  await expect(gm.getByRole("progressbar")).toHaveCount(0);
  await expect(gm.getByRole("button", { name: "Award XP" })).toHaveCount(0);
});
