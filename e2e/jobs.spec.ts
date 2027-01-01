import { expect, test, type Page } from "@playwright/test";

import { DM, PLAYER1, campaignId, fetchHtml, futureDate, go, login, resetDatabase, sql, userId } from "./support";
import { CHANNEL, startFakeDiscord } from "./discord";

/**
 * The background job queue (src/lib/jobs): a Discord post that fails
 * because Discord is down is tried again until it gets through, exactly
 * once; one that gave up is listed in Admin → Jobs, where Try again sends
 * it. Discord is faked as in discord-bot.spec.ts, with an outage switch.
 */
test.describe.configure({ mode: "serial" });

const DM_DISCORD = "200000000000000001";

let cid: string;
let dm: Page;
let discord: Awaited<ReturnType<typeof startFakeDiscord>>;

const posts = () => discord.requests.filter((r) => r.method === "POST" && r.path === `/channels/${CHANNEL}/messages`);
const refusedPosts = () => discord.refused.filter((r) => r.method === "POST" && r.path === `/channels/${CHANNEL}/messages`);
const postsAbout = (title: string) => posts().filter((p) => JSON.stringify(p.body).includes(title));
const notifyJobs = (state: string) => sql(`SELECT count(*) FROM pgboss.job WHERE name = 'discord.notify' AND state = '${state}'`);

async function proposeSession(title: string, day: number) {
  await go(dm, `/campaigns/${cid}/sessions`);
  await dm.getByRole("button", { name: "Propose a session" }).click();
  await dm.fill("#title", title);
  await dm.fill("#startsAt", futureDate(day, "19:00"));
  await dm.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(dm.getByRole("dialog")).toHaveCount(0);
}

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  sql(`DELETE FROM pgboss.job WHERE state = 'failed'`);
  cid = campaignId();
  discord = await startFakeDiscord();
  sql(`INSERT INTO "Account" (id, "userId", type, provider, "providerAccountId")
       VALUES ('acct_${DM_DISCORD}', '${userId(DM)}', 'oauth', 'discord', '${DM_DISCORD}')`);
  sql(`UPDATE "Campaign" SET "discordChannelId" = '${CHANNEL}'`);
  dm = await login(browser, DM);
});

test.afterAll(async () => {
  await dm?.context().close();
  await discord?.close();
});

test("a post that fails while Discord is down goes out once it's back, and only once", async () => {
  discord.setDown(true);
  await proposeSession("Session 4: The Long Night", 3);

  // It was tried, refused, and is waiting to be tried again.
  await expect.poll(() => refusedPosts().length).toBeGreaterThan(0);
  await expect.poll(() => notifyJobs("retry"), { timeout: 10_000 }).toBe("1");
  expect(postsAbout("Session 4: The Long Night")).toHaveLength(0);

  discord.setDown(false);
  await expect.poll(() => postsAbout("Session 4: The Long Night").length, { timeout: 20_000 }).toBe(1);
  await expect.poll(() => sql(`SELECT count(*) FROM "DiscordSessionMessage"`)).toBe("1");
  await expect.poll(() => notifyJobs("retry")).toBe("0");

  // No second copy turns up later.
  await dm.waitForTimeout(3000);
  expect(postsAbout("Session 4: The Long Night")).toHaveLength(1);
});

test("a post that gave up is listed in Admin → Jobs, and Try again sends it", async () => {
  await go(dm, "/admin/jobs");
  await expect(dm.getByTestId("jobs-health")).toContainText("Nothing has given up in the last week.");

  discord.setDown(true);
  await proposeSession("Session 5: Dawn", 4);
  await expect.poll(() => notifyJobs("retry"), { timeout: 10_000 }).toBe("1");
  // Skip the rest of the hour of retries: it has given up.
  sql(`UPDATE pgboss.job SET state = 'failed', completed_on = now(), output = '{"message": "Discord answered 503"}'
       WHERE name = 'discord.notify' AND state = 'retry'`);

  await go(dm, "/admin/jobs");
  await expect(dm.getByTestId("jobs-health")).toContainText("1 job gave up in the last week.");
  const failed = dm.getByRole("list", { name: "Jobs that gave up" }).getByRole("listitem");
  await expect(failed).toHaveCount(1);
  await expect(failed).toContainText("Discord post");
  await expect(failed).toContainText("Discord answered 503");

  discord.setDown(false);
  await failed.getByRole("button", { name: "Try again: Discord post" }).click();
  await expect(dm.getByText("It's back in the queue.")).toBeVisible();
  await expect.poll(() => postsAbout("Session 5: Dawn").length, { timeout: 20_000 }).toBe(1);
  await expect(dm.getByTestId("jobs-health")).toContainText("Nothing has given up in the last week.");
});

test("Admin → Jobs is for admins only", async ({ browser }) => {
  const player = await login(browser, PLAYER1);
  expect(await fetchHtml(player, "/admin/jobs")).not.toContain("Background jobs");
  await player.context().close();
});
