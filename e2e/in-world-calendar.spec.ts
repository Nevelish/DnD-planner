import { expect, test, type Page } from "@playwright/test";

import { DM, PLAYER1, campaignId, fetchHtml, go, login, resetDatabase, sql, tamper, userId } from "./support";

/** In-world dates: when each session happens in the story. The DM can set
 * one on any session; players only on played ones, as with recaps. */
test.describe.configure({ mode: "serial" });

let cid: string, upcoming: string;
let dm: Page, percy: Page;
const url = (id: string) => `/campaigns/${cid}/sessions/${id}`;
const stored = (id: string) => sql(`SELECT coalesce("inWorldDate", '<none>') FROM "SessionProposal" WHERE id = '${id}'`);

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  upcoming = sql(`SELECT id FROM "SessionProposal" LIMIT 1`);
  const dmId = userId(DM);
  sql(`INSERT INTO "SessionProposal" (id, "campaignId", "proposedById", title, "startsAt", status, recap, "inWorldDate", "updatedAt") VALUES
       ('road', '${cid}', '${dmId}', 'The Road North', now() - interval '9 days', 'COMPLETED', 'We left Waterdeep.', '1st of Mirtul, 1492 DR', now()),
       ('ambush', '${cid}', '${dmId}', 'Goblin Ambush', now() - interval '2 days', 'COMPLETED', 'Goblins, everywhere.', NULL, now()),
       ('draft', '${cid}', '${dmId}', 'Secret plans', now() + interval '30 days', 'DRAFT', NULL, NULL, now())`);
  [dm, percy] = await Promise.all([login(browser, DM), login(browser, PLAYER1)]);
});

test.afterAll(async () => {
  await Promise.all([dm, percy].map((p) => p?.context().close()));
});

test("a player dates a played session, with the one before as a hint", async () => {
  await go(percy, url("ambush"));
  await percy.getByRole("button", { name: "Add the in-world date" }).click();
  await expect(percy.getByText("The session before: 1st of Mirtul, 1492 DR")).toBeVisible();
  await percy.getByLabel("In-world date").fill("  3rd of   Mirtul, 1492 DR ");
  await percy.getByRole("button", { name: "Save" }).click();
  await expect(percy.getByTestId("in-world-date")).toHaveText("In the story:3rd of Mirtul, 1492 DR");
  expect(stored("ambush")).toBe("3rd of Mirtul, 1492 DR");
});

test("the log reads as the story's timeline, and the overview and search show it", async () => {
  await go(percy, `/campaigns/${cid}/log`);
  const cards = percy.locator("ol > li");
  await expect(cards.nth(0)).toContainText("1st of Mirtul, 1492 DR · Played");
  await expect(cards.nth(1)).toContainText("3rd of Mirtul, 1492 DR · Played");

  await go(percy, `/campaigns/${cid}`);
  await expect(percy.getByText("Goblin Ambush · 3rd of Mirtul, 1492 DR ·")).toBeVisible();

  await go(percy, `/campaigns/${cid}/search?q=mirtul`);
  const sessions = percy.getByRole("region", { name: "Sessions" });
  await expect(sessions.locator("li")).toHaveCount(2);
  await expect(sessions).toContainText("Goblin Ambush");
  await expect(sessions).toContainText("1st of Mirtul, 1492 DR");
});

test("only the DM can date a session before it's played", async () => {
  await go(percy, url(upcoming));
  await expect(percy.getByText("Session 1: Into the Dungeon")).toBeVisible();
  await expect(percy.getByRole("button", { name: "Add the in-world date" })).toHaveCount(0);

  await go(dm, url(upcoming));
  await dm.getByRole("button", { name: "Add the in-world date" }).click();
  await expect(dm.getByText("The session before: 3rd of Mirtul, 1492 DR")).toBeVisible();
  await dm.getByLabel("In-world date").fill("5th of Mirtul, 1492 DR");
  await dm.getByRole("button", { name: "Save" }).click();
  await expect(dm.getByTestId("in-world-date")).toContainText("5th of Mirtul, 1492 DR");

  // Players see it, but can't change it yet.
  await go(percy, url(upcoming));
  await expect(percy.getByTestId("in-world-date")).toContainText("5th of Mirtul, 1492 DR");
  await expect(percy.getByRole("button", { name: "Edit the in-world date" })).toHaveCount(0);
});

test("the server checks it too: no dating upcoming sessions or drafts as a player", async () => {
  await go(percy, url("ambush"));
  for (const [victim, message] of [
    [upcoming, "Only the DM can set the in-world date before the session has been played."],
    ["draft", "Session not found."],
  ] as const) {
    await percy.getByRole("button", { name: "Edit the in-world date" }).click();
    await percy.getByLabel("In-world date").fill("Hacked");
    const swapped = await tamper(percy, "ambush", victim, () => percy.getByRole("button", { name: "Save" }).click());
    expect(swapped).toBe(true);
    await expect(percy.getByText(message)).toBeVisible();
    await percy.getByRole("button", { name: "Cancel" }).click();
  }
  expect(stored(upcoming)).toBe("5th of Mirtul, 1492 DR");
  expect(stored("draft")).toBe("<none>");
  expect(stored("ambush")).toBe("3rd of Mirtul, 1492 DR");
});

test("a draft's page is the DM's alone, even by its address", async () => {
  const forPercy = await fetchHtml(percy, url("draft"));
  expect(forPercy).toContain("Nothing here");
  expect(forPercy).not.toContain("Secret plans");
  expect(await fetchHtml(dm, url("draft"))).toContain("Secret plans");
});

test("clearing it removes it", async () => {
  await go(percy, url("ambush"));
  await percy.getByRole("button", { name: "Edit the in-world date" }).click();
  await percy.getByLabel("In-world date").fill("");
  await percy.getByRole("button", { name: "Save" }).click();
  await expect(percy.getByRole("button", { name: "Add the in-world date" })).toBeVisible();
  expect(stored("ambush")).toBe("<none>");
});
