import { expect, test, type Page } from "@playwright/test";

import { DM, PLAYER1, PLAYER2, campaignId, go, login, resetDatabase, sql, userId } from "./support";
import { CHANNEL, startFakeDiscord } from "./discord";

/** The Stats tab: totals, players' sessions and streaks, and a year in
 * review the DM can post to Discord. */
test.describe.configure({ mode: "serial" });

let dm: Page, percy: Page;
let cid = "";
let discord: Awaited<ReturnType<typeof startFakeDiscord>>;

const member = (email: string) => sql(`SELECT id FROM "CampaignMember" WHERE "userId" = '${userId(email)}'`);

function played(id: string, startsAt: string, minutes: number | null, came: string[], extra: Record<string, string> = {}) {
  const cols = Object.keys(extra).map((k) => `, "${k}"`).join("");
  const vals = Object.values(extra).map((v) => `, ${v}`).join("");
  sql(`INSERT INTO "SessionProposal" (id, "campaignId", "proposedById", "startsAt", "durationMinutes", status, "createdAt", "updatedAt"${cols})
       VALUES ('${id}', '${cid}', '${userId(DM)}', '${startsAt}', ${minutes ?? "NULL"}, 'COMPLETED', now(), now()${vals})`);
  for (const email of [PLAYER1, PLAYER2]) {
    sql(`INSERT INTO "Rsvp" (id, "sessionProposalId", "memberId", status, "updatedAt")
         VALUES ('r_${id}_${email.slice(0, 7)}', '${id}', '${member(email)}', '${came.includes(email) ? "YES" : "NO"}', now())`);
  }
}

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  discord = await startFakeDiscord();
  sql(`UPDATE "Campaign" SET "discordChannelId" = '${CHANNEL}'`);
  sql(`UPDATE "CampaignMember" SET "joinedAt" = '2025-01-01T12:00:00Z'`);
  [dm, percy] = await Promise.all([DM, PLAYER1].map((e) => login(browser, e)));
});

test.afterAll(async () => {
  await discord?.close();
  await Promise.all([dm, percy].map((p) => p?.context().close()));
});

test("before anything's been played, there's nothing to show", async () => {
  await go(percy, `/campaigns/${cid}/stats`);
  await expect(percy.getByText("No sessions played yet. Stats show up here after the first one.")).toBeVisible();
});

test("totals, players and streaks, for everyone in the campaign", async () => {
  const rin = userId(PLAYER2);
  played("s1", "2025-03-15T17:00:00Z", 240, [PLAYER1, PLAYER2], {
    title: "'The Docks'", recap: "'Things happened.'", recapAuthorId: `'${rin}'`, inWorldDate: "'1st of Mirtul'",
  });
  played("s2", "2025-03-29T17:00:00Z", null, [PLAYER1]);
  played("s3", "2025-11-08T17:00:00Z", 300, [PLAYER1, PLAYER2], {
    title: "'The Long Night'", recap: "'More things.'", recapAuthorId: `'${rin}'`, inWorldDate: "'20th of Kythorn'",
  });
  played("s4", "2026-01-10T17:00:00Z", 120, [PLAYER1, PLAYER2]);
  sql(`INSERT INTO "SessionProposal" (id, "campaignId", "proposedById", "startsAt", status, "createdAt", "updatedAt")
       VALUES ('c1', '${cid}', '${userId(DM)}', '2025-05-01T17:00:00Z', 'CANCELLED', now(), now())`);

  await go(percy, `/campaigns/${cid}/stats`);
  const totals = percy.locator("dl[aria-label='Campaign totals']");
  const tile = (label: string) => totals.locator("div").filter({ has: percy.getByText(label, { exact: true }) });
  await expect(tile("Sessions played")).toContainText("4");
  await expect(tile("At the table")).toContainText("14 hours");
  await expect(tile("Average session")).toContainText("3.5 hours");
  await expect(tile("Usually")).toContainText("Saturdays");
  await expect(tile("Usually")).toContainText("About every 100 days");
  await expect(tile("Longest session")).toContainText("5 hours");
  await expect(tile("Longest session")).toContainText("The Long Night");
  await expect(tile("Recaps written")).toContainText("2 of 4");
  await expect(tile("Recaps written")).toContainText("Most by Rin Rogue");
  await expect(tile("Cancelled")).toContainText("1");
  await expect(tile("In the story")).toContainText("20th of Kythorn");
  await expect(tile("In the story")).toContainText("Since 1st of Mirtul");

  const rows = percy.getByRole("table", { name: "Players" }).getByRole("row");
  await expect(rows.nth(1)).toHaveText(/Percy Player\s*4 \/ 4\s*4\s*4/);
  await expect(rows.nth(2)).toHaveText(/Rin Rogue\s*3 \/ 4\s*2\s*2/);
});

test("the year in review, for each year played", async () => {
  await go(percy, `/campaigns/${cid}/stats`);
  const review = percy.getByRole("region", { name: "Year in review" });
  await expect(review.getByText("2026 in review")).toBeVisible();
  await expect(review).toContainText("1, 2 hours at the table");

  await review.getByRole("navigation", { name: "Years" }).getByRole("link", { name: "2025" }).click();
  await expect(review.getByText("2025 in review")).toBeVisible();
  await expect(review).toContainText("3, 12 hours at the table");
  await expect(review).toContainText("Busiest monthMarch (2 sessions)");
  await expect(review).toContainText("Most sessionsPercy Player (3)");
  await expect(review).toContainText("Never missed onePercy Player");
  await expect(review).toContainText("New to the tablePercy Player and Rin Rogue");
  await expect(review).toContainText("Recaps written2, most by Rin Rogue (2)");
  await expect(review).toContainText("In the story1st of Mirtul to 20th of Kythorn");

  // Only the DM can post it.
  await expect(review.getByRole("button", { name: "Post to Discord" })).toHaveCount(0);
});

test("the DM posts the year in review to Discord", async () => {
  await go(dm, `/campaigns/${cid}/stats?year=2025`);
  await dm.getByRole("button", { name: "Post to Discord" }).click();
  await expect(dm.getByText("Posted to Discord.")).toBeVisible();
  const post = discord.requests.find((r) => r.method === "POST" && r.path === `/channels/${CHANNEL}/messages`)!.body as {
    embeds: { title: string; description: string; url: string }[];
  };
  expect(post.embeds[0].title).toBe("Curse of the Crimson Throne: 2025 in review");
  expect(post.embeds[0].description.split("\n")).toEqual([
    "**3** sessions, **12 hours** at the table.",
    "Longest session: **The Long Night**, 5 hours.",
    "Busiest month: March (2 sessions).",
    "Most sessions: Percy Player (3).",
    "Never missed one: Percy Player.",
    "New to the table: Percy Player and Rin Rogue.",
    "Recaps written: 2, most by Rin Rogue (2).",
    "In the story: from *1st of Mirtul* to *20th of Kythorn*.",
  ]);
  expect(post.embeds[0].url).toMatch(new RegExp(`/campaigns/${cid}/stats\\?year=2025$`));
});
