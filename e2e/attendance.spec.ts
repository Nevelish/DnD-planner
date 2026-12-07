import { expect, test, type Page } from "@playwright/test";

import { DM, PLAYER1, PLAYER2, campaignId, fetchHtml, go, login, resetDatabase, sql, userId } from "./support";

/** The DM's attendance overview on the Members page: the last played
 * sessions, and how each player answered them. */
test.describe.configure({ mode: "serial" });

let cid: string, dm: Page, percy: Page;

const marks = async (page: Page, player: string) =>
  page.getByRole("row", { name: new RegExp(player) }).evaluate((row) =>
    [...row.querySelectorAll("td")].slice(0, -1).map((td) => td.querySelector("[aria-label]")?.getAttribute("aria-label") ?? td.textContent),
  );

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  const dmId = userId(DM);
  // Percy has been here all along; Rin joined two weeks ago.
  sql(`UPDATE "CampaignMember" SET "joinedAt" = now() - interval '90 days' WHERE "userId" = '${userId(PLAYER1)}'`);
  sql(`UPDATE "CampaignMember" SET "joinedAt" = now() - interval '15 days' WHERE "userId" = '${userId(PLAYER2)}'`);
  sql(`INSERT INTO "SessionProposal" (id, "campaignId", "proposedById", title, "startsAt", status, "updatedAt") VALUES
       ${[50, 40, 30, 20, 10].map((d, i) => `('s${i + 1}', '${cid}', '${dmId}', 'Session ${i + 1}', now() - interval '${d} days', 'COMPLETED', now())`).join(",")},
       ('cancelled', '${cid}', '${dmId}', 'Called off', now() - interval '5 days', 'CANCELLED', now())`);
  const answer = (session: string, email: string, status: string) =>
    sql(`INSERT INTO "Rsvp" (id, "sessionProposalId", "memberId", status, "respondedAt", "updatedAt")
         SELECT 'r_${session}_' || m.id, '${session}', m.id, '${status}', now(), now() FROM "CampaignMember" m WHERE m."userId" = '${userId(email)}'`);
  answer("s1", PLAYER1, "YES");
  answer("s2", PLAYER1, "YES");
  answer("s3", PLAYER1, "MAYBE");
  answer("s4", PLAYER1, "NO");
  // Rin was away for the last one and didn't answer.
  sql(`INSERT INTO "AwayPeriod" (id, "userId", "startsOn", "endsOn") VALUES
       ('rin_away', '${userId(PLAYER2)}', (now() - interval '11 days')::date, (now() - interval '9 days')::date)`);
  [dm, percy] = await Promise.all([login(browser, DM), login(browser, PLAYER1)]);
});

test.afterAll(async () => {
  await Promise.all([dm, percy].map((p) => p?.context().close()));
});

test("the DM sees who came to the last played sessions", async () => {
  await go(dm, `/campaigns/${cid}/members`);
  const table = dm.getByRole("table", { name: "Attendance" });
  await expect(table).toBeVisible();
  // Five played sessions, oldest first; the cancelled and upcoming ones aren't there.
  await expect(table.getByRole("columnheader")).toHaveCount(7);
  await expect(table.getByRole("link", { name: /\d/ })).toHaveCount(5);
  await expect(table.getByRole("link").first()).toHaveAttribute("href", `/campaigns/${cid}/sessions/s1`);

  expect(await marks(dm, "Percy Player")).toEqual([
    "Came (said they were in)",
    "Came (said they were in)",
    "Said maybe",
    "Couldn't make it",
    "Didn't answer",
  ]);
  const percyRow = dm.getByRole("row", { name: /Percy Player/ });
  await expect(percyRow).toContainText("2 of 5");
  await expect(percyRow).toContainText(/Missed the last 3, last came \d+ \w+/);

  // Rin wasn't in the campaign for the first four, and was away for the last.
  expect(await marks(dm, "Rin Rogue")).toEqual([...Array(4).fill("Not in the campaign yet"), "Away"]);
  const rinRow = dm.getByRole("row", { name: /Rin Rogue/ });
  await expect(rinRow).toContainText("0 of 1");
  await expect(rinRow).not.toContainText("Missed the last");
});

test("players don't see it", async () => {
  await go(percy, `/campaigns/${cid}/members`);
  await expect(percy.getByText("Rin Rogue").first()).toBeVisible(); // the member list is there
  await expect(percy.getByText("Attendance")).toHaveCount(0);
  expect(await fetchHtml(percy, `/campaigns/${cid}/members`)).not.toContain("Missed the last");
});

test("before any session is played, it says so", async () => {
  sql(`DELETE FROM "SessionProposal" WHERE status = 'COMPLETED'`);
  await go(dm, `/campaigns/${cid}/members`);
  await expect(dm.getByText("Nothing yet: this fills in as sessions are played.")).toBeVisible();
});
