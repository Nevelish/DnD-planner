import { expect, test, type Page } from "@playwright/test";

import { DM, PLAYER1, PLAYER2, campaignId, fetchHtml, go, login, resetDatabase, sql, tamper, userId } from "./support";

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
  await expect(table.getByRole("link").first()).toHaveAttribute("href", `/campaigns/${cid}/sessions/s1#who-came`);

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

test("the DM ticks who actually came, and attendance and stats go by it", async () => {
  // Percy said "I'm in" to session 2 but didn't make it. Rin hadn't joined yet, so isn't listed.
  await go(dm, `/campaigns/${cid}/sessions/s2`);
  const card = dm.locator("#who-came");
  await expect(card.getByText("Who came?", { exact: true })).toBeVisible();
  const percyBox = card.getByRole("checkbox", { name: /Percy Player/ });
  await expect(percyBox).toBeChecked(); // from their "I'm in"
  await expect(card.getByText("Said: Going")).toBeVisible();
  await expect(card.getByRole("checkbox")).toHaveCount(1);
  await expect(card).toContainText("Not saved yet: until you do");
  await percyBox.uncheck();
  await card.getByRole("button", { name: "Save who came" }).click();
  await expect(dm.getByText("Saved: 0 of 1 came.")).toBeVisible();

  // It stays saved.
  await go(dm, `/campaigns/${cid}/sessions/s2`);
  await expect(card.getByRole("checkbox", { name: /Percy Player/ })).not.toBeChecked();
  await expect(card.getByRole("button", { name: "Saved" })).toBeDisabled();

  // Percy didn't answer for the last one, but turned up anyway. Rin was away.
  await go(dm, `/campaigns/${cid}/sessions/s5`);
  await expect(card.getByRole("checkbox")).toHaveCount(2);
  await expect(card.getByRole("checkbox", { name: /Percy Player/ })).not.toBeChecked();
  await card.getByRole("checkbox", { name: /Percy Player/ }).check();
  await expect(card).toContainText("Not saved yet");
  await card.getByRole("button", { name: "Save who came" }).click();
  await expect(dm.getByText("Saved: 1 of 2 came.")).toBeVisible();

  await go(dm, `/campaigns/${cid}/members`);
  expect(await marks(dm, "Percy Player")).toEqual([
    "Came (said they were in)", // not ticked yet, so their answer stands
    "Said they were in, didn't come",
    "Said maybe",
    "Couldn't make it",
    "Came",
  ]);
  const percyRow = dm.getByRole("row", { name: /Percy Player/ });
  await expect(percyRow).toContainText("2 of 5");
  await expect(percyRow).not.toContainText("Missed the last");
  expect(await marks(dm, "Rin Rogue")).toEqual([...Array(4).fill("Not in the campaign yet"), "Away"]);

  // Stats, which everyone sees, count the same way.
  await go(percy, `/campaigns/${cid}/stats`);
  await expect(percy.getByRole("table", { name: "Players" }).getByRole("row", { name: /Percy Player/ })).toHaveText(
    /Percy Player\s*2 \/ 5/,
  );
});

test("only the DM sees or saves who came, and only for players", async () => {
  await go(percy, `/campaigns/${cid}/sessions/s5`);
  await expect(percy.getByText("Session 5", { exact: true })).toBeVisible();
  expect(await fetchHtml(percy, `/campaigns/${cid}/sessions/s5`)).not.toContain("Who came?");

  // Not before the session has started.
  sql(`INSERT INTO "SessionProposal" (id, "campaignId", "proposedById", title, "startsAt", status, "updatedAt")
       VALUES ('later', '${cid}', '${userId(DM)}', 'Later', now() + interval '2 days', 'CONFIRMED', now())`);
  await go(dm, `/campaigns/${cid}/sessions/later`);
  await expect(dm.getByText("Later", { exact: true })).toBeVisible();
  await expect(dm.locator("#who-came")).toHaveCount(0);

  // A doctored list with the DM on it as a player is refused.
  const member = (email: string) => sql(`SELECT id FROM "CampaignMember" WHERE "userId" = '${userId(email)}'`);
  await go(dm, `/campaigns/${cid}/sessions/s5`);
  const card = dm.locator("#who-came");
  await card.getByRole("checkbox", { name: /Rin Rogue/ }).check();
  const swapped = await tamper(dm, member(PLAYER2), member(DM), () =>
    card.getByRole("button", { name: "Save who came" }).click(),
  );
  expect(swapped).toBe(true);
  await expect(dm.getByText("Someone on that list isn't a player here any more.", { exact: false })).toBeVisible();
  expect(sql(`SELECT count(*) FROM "SessionAttendance" WHERE "sessionProposalId" = 's5'`)).toBe("1");
});

test("before any session is played, it says so", async () => {
  sql(`DELETE FROM "SessionProposal" WHERE status = 'COMPLETED'`);
  await go(dm, `/campaigns/${cid}/members`);
  await expect(dm.getByText("Nothing yet: this fills in as sessions are played.")).toBeVisible();
});
