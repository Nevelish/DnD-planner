import { expect, test, type Page } from "@playwright/test";

import {
  DM,
  PLAYER1,
  addPlayer,
  campaignId,
  fetchHtml,
  go,
  login,
  resetDatabase,
  sql,
  tamper,
  userId,
  confirmDialog,
} from "./support";

/**
 * Deleting a campaign moves it to its owner's Trash for 30 days: it's gone
 * for everyone at once (pages, lists, calendar, feed, invite link), and its
 * owner can put it back, whole, from the Campaigns page.
 */
test.describe.configure({ mode: "serial" });

const NAME = "Curse of the Crimson Throne";
const SESSION = "Session 1: Into the Dungeon";
let cid: string, sessionId: string, inviteCode: string, feed: string;
let dm: Page, p1: Page;

const deletedAt = () => sql(`SELECT coalesce("deletedAt"::text, '-') FROM "Campaign" WHERE id = '${cid}'`);
const trashItem = (page: Page, name: string) =>
  page.getByRole("region", { name: "Trash" }).getByRole("listitem", { name, exact: true });

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  sessionId = sql(`SELECT id FROM "SessionProposal" WHERE "campaignId" = '${cid}' LIMIT 1`);
  inviteCode = sql(`SELECT "inviteCode" FROM "Campaign" WHERE id = '${cid}'`);
  sql(`UPDATE "User" SET "calendarToken" = 'feedtoken-percy' WHERE email = '${PLAYER1}'`);
  feed = "/api/calendar/feedtoken-percy";
  [dm, p1] = await Promise.all([login(browser, DM), login(browser, PLAYER1)]);
});

test.afterAll(async () => {
  await Promise.all([dm, p1].map((page) => page?.context().close()));
});

test("deleting a campaign hides it from everyone at once", async () => {
  expect(await (await p1.context().request.get(feed)).text()).toContain(SESSION);

  await go(dm, `/campaigns/${cid}/settings`);
  await dm.getByRole("button", { name: "Delete campaign" }).click();
  await expect(dm.getByRole("alertdialog")).toContainText("put it back, as it was, for 30 days");
  await dm.getByRole("button", { name: "Move to Trash" }).click();
  await dm.waitForURL("**/campaigns");
  await expect(dm.getByText("Campaign moved to the Trash.")).toBeVisible();
  expect(deletedAt()).not.toBe("-");

  for (const page of [dm, p1]) {
    for (const path of [`/campaigns/${cid}`, `/campaigns/${cid}/sessions/${sessionId}`, `/campaigns/${cid}/notes`]) {
      const html = await fetchHtml(page, path);
      expect(html, path).toContain("Nothing here");
      expect(html, path).not.toContain(SESSION);
    }
    for (const path of ["/dashboard", "/calendar", "/one-shots"]) {
      const html = await fetchHtml(page, path);
      expect(html, path).not.toContain(SESSION);
      expect(html, path).not.toContain(NAME);
    }
  }
  // Only its owner sees it, in the Trash on the Campaigns page.
  await expect(dm.getByRole("link", { name: new RegExp(NAME) })).toHaveCount(0);
  await expect(trashItem(dm, NAME)).toContainText("Gone for good on");
  expect(await fetchHtml(p1, "/campaigns")).not.toContain(NAME);

  // The calendar feed and the invite link forget it too.
  expect(await (await p1.context().request.get(feed)).text()).not.toContain(SESSION);
  await go(p1, `/invite/${inviteCode}`);
  await expect(p1.getByText(NAME)).toHaveCount(0);
});

test("nobody else can put it back or delete it for good, even with a forged request", async () => {
  // Percy makes and deletes a campaign of their own, then replays its
  // buttons with the DM's campaign's id swapped in.
  sql(`INSERT INTO "Campaign" (id, name, "ownerId", "inviteCode", "deletedAt", "updatedAt")
       VALUES ('percyc', 'Percy''s campaign', '${userId(PLAYER1)}', 'percyinvite', now(), now())`);
  await go(p1, "/campaigns");
  const own = trashItem(p1, "Percy's campaign");
  expect(await tamper(p1, "percyc", cid, () => own.getByRole("button", { name: "Put back" }).click())).toBe(true);
  await expect(p1.getByText("That campaign is no longer in the Trash.")).toBeVisible();
  expect(deletedAt()).not.toBe("-");

  await go(p1, "/campaigns");
  expect(await tamper(p1, "percyc", cid, async () => {
    await trashItem(p1, "Percy's campaign").getByRole("button", { name: "Delete for good" }).click();
    await confirmDialog(p1, "Delete for good");
  })).toBe(true);
  expect(sql(`SELECT count(*) FROM "Campaign" WHERE id = '${cid}'`)).toBe("1");
});

test("its owner puts it back, whole, for everyone", async () => {
  await go(dm, "/campaigns");
  await trashItem(dm, NAME).getByRole("button", { name: "Put back" }).click();
  await expect(dm.getByText(`“${NAME}” is back.`)).toBeVisible();
  await expect(trashItem(dm, NAME)).toHaveCount(0);
  expect(deletedAt()).toBe("-");

  await go(p1, `/campaigns/${cid}`);
  await expect(p1.getByText(SESSION).first()).toBeVisible();
  expect(await (await p1.context().request.get(feed)).text()).toContain(SESSION);
  // The DM's notebook came back too.
  expect(await fetchHtml(dm, `/campaigns/${cid}/notes`)).toContain("Campaign notes");
});

test("a campaign in the Trash over 30 days is deleted for good on its own", async () => {
  sql(`UPDATE "Campaign" SET "deletedAt" = now() - interval '31 days' WHERE id = 'percyc'`);
  sql(`UPDATE "Campaign" SET "deletedAt" = now() - interval '29 days' WHERE id = '${cid}'`);
  await expect.poll(() => sql(`SELECT count(*) FROM "Campaign" WHERE id = 'percyc'`), { timeout: 15_000 }).toBe("0");
  expect(sql(`SELECT count(*) FROM "Campaign" WHERE id = '${cid}'`)).toBe("1");
  sql(`UPDATE "Campaign" SET "deletedAt" = NULL WHERE id = '${cid}'`);
});

test("deleting an account takes the campaigns in its Trash with it", async () => {
  addPlayer("gary@example.com", "Gone Gary");
  const gary = userId("gary@example.com");
  sql(`INSERT INTO "Campaign" (id, name, "ownerId", "inviteCode", "deletedAt", "updatedAt")
       VALUES ('garyc', 'Gary''s campaign', '${gary}', 'garyinvite', now(), now())`);
  sql(`UPDATE "User" SET role = 'ADMIN' WHERE email = '${DM}'`);

  await go(dm, "/admin/users");
  await dm.getByRole("button", { name: "Actions for Gone Gary" }).click();
  await dm.getByRole("menuitem", { name: "Delete account" }).click();
  await dm.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect.poll(() => sql(`SELECT count(*) FROM "User" WHERE id = '${gary}'`)).toBe("0");
  expect(sql(`SELECT count(*) FROM "Campaign" WHERE id = 'garyc'`)).toBe("0");
});
