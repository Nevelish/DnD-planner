import { expect, test, type Page } from "@playwright/test";

import { DM, PLAYER1, campaignId, go, hasHorizontalScroll, login, resetDatabase, sql } from "./support";

/** The planner on a phone: nothing scrolls sideways, every campaign tab can
 * be seen, and the things people do on a phone (RSVP, check the calendar,
 * search) fit and are easy to tap. */
test.describe.configure({ mode: "serial" });

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

let cid: string, upcoming: string, gm: Page, percy: Page;

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  upcoming = sql(`SELECT id FROM "SessionProposal" WHERE status = 'PROPOSED' LIMIT 1`);
  sql(`UPDATE "Campaign" SET "gameSystem" = 'PF2E'`);
  sql(`INSERT INTO "SessionProposal" (id, "campaignId", "proposedById", title, "startsAt", "durationMinutes", status, recap, "updatedAt")
       SELECT 'played1', c.id, c."ownerId", 'The Gauntlight', now() - interval '7 days', 240, 'COMPLETED',
       'We reached the lighthouse.', now() FROM "Campaign" c`);
  [gm, percy] = await Promise.all([login(browser, DM, PHONE), login(browser, PLAYER1, PHONE)]);
});

test.afterAll(async () => {
  await Promise.all([gm, percy].map((page) => page?.context().close()));
});

test("no page scrolls sideways", async () => {
  const pages = [
    "/dashboard",
    "/campaigns",
    "/one-shots",
    "/calendar",
    "/account",
    "/notifications",
    `/campaigns/${cid}`,
    `/campaigns/${cid}/sessions`,
    `/campaigns/${cid}/sessions/${upcoming}`,
    `/campaigns/${cid}/sessions/played1`,
    `/campaigns/${cid}/log`,
    `/campaigns/${cid}/roster`,
    `/campaigns/${cid}/notes`,
    `/campaigns/${cid}/notes/party`,
    `/campaigns/${cid}/requests`,
    `/campaigns/${cid}/stats`,
    `/campaigns/${cid}/safety`,
    `/campaigns/${cid}/members`,
  ];
  for (const [page, paths] of [
    [gm, [...pages, `/campaigns/${cid}/settings`, `/campaigns/${cid}/notes/pictures`]],
    [percy, pages],
  ] as const) {
    for (const path of paths) {
      await go(page, path);
      expect(await hasHorizontalScroll(page), `${path} scrolls sideways`).toBe(false);
    }
  }
});

test("every campaign tab is on screen, and the search is an icon that opens the search page", async () => {
  await go(gm, `/campaigns/${cid}`);
  const tabs = gm.locator("nav").filter({ has: gm.getByRole("link", { name: "Overview" }) });
  for (const name of ["Overview", "Sessions", "Roster", "Notes", "Requests", "Stats", "Safety", "Members", "Settings"]) {
    await expect(tabs.getByRole("link", { name, exact: true })).toBeInViewport({ ratio: 1 });
  }

  await expect(gm.getByRole("searchbox", { name: "Search this campaign" })).toBeHidden();
  await gm.getByRole("link", { name: "Search this campaign" }).click();
  await gm.waitForURL(`**/campaigns/${cid}/search`);
  await expect(gm.getByRole("searchbox", { name: "Search this campaign" })).toBeVisible();
});

test("the next session comes first on the overview, with RSVP buttons that fit and are easy to tap", async () => {
  await go(percy, `/campaigns/${cid}`);
  const next = percy.locator('[data-slot="card"]', { hasText: "Session 1: Into the Dungeon" });
  const about = percy.locator('[data-slot="card"]', { hasText: "About" });
  expect((await next.boundingBox())!.y).toBeLessThan((await about.boundingBox())!.y);

  const card = (await next.boundingBox())!;
  for (const name of ["Yes, I'm in", "Maybe", "Can't make it"]) {
    const box = (await next.getByRole("button", { name }).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(card.x);
    expect(box.x + box.width, `${name} sticks out of the card`).toBeLessThanOrEqual(card.x + card.width);
    expect(box.height, `${name} is too small to tap`).toBeGreaterThanOrEqual(44);
  }
  await next.getByRole("button", { name: "Maybe" }).click();
  await expect(percy.getByText("Marked as maybe.")).toBeVisible();
});

test("the calendar starts as a list of what's coming up, with the month a tap away", async () => {
  await go(percy, "/calendar");
  const list = percy.getByRole("link", { name: /Session 1: Into the Dungeon/ });
  await expect(list).toBeVisible();
  await expect(list).toContainText("Curse of the Crimson Throne");
  await expect(percy.getByText("The Gauntlight")).toBeHidden(); // played: only in the month

  await percy.getByRole("button", { name: "Month" }).click();
  await expect(percy.locator(".rbc-month-view")).toBeVisible();
  await expect(list).toBeHidden();

  await percy.getByRole("button", { name: "Coming up" }).click();
  await list.click();
  await percy.waitForURL(`**/campaigns/${cid}/sessions/${upcoming}`);
});

test("on a computer it's as before: the month calendar, and the search box in the header", async ({ browser }) => {
  const desktop = await login(browser, PLAYER1);
  await go(desktop, "/calendar");
  await expect(desktop.locator(".rbc-month-view")).toBeVisible();
  await expect(desktop.getByRole("button", { name: "Coming up" })).toBeHidden();

  await go(desktop, `/campaigns/${cid}`);
  await expect(desktop.getByRole("searchbox", { name: "Search this campaign" })).toBeVisible();
  await expect(desktop.getByRole("link", { name: "Search this campaign" })).toBeHidden();
  await desktop.context().close();
});
