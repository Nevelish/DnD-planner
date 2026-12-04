import http from "node:http";
import { expect, test, type Page } from "@playwright/test";

import { DM, PLAYER1, campaignId, futureDate, go, login, resetDatabase, sql } from "./support";
import { CHANNEL, startFakeDiscord } from "./discord";

/** The campaign's Foundry address: "Join on Foundry" on sessions that
 * aren't in person, with whether a world is running. A fake Foundry answers
 * /api/status (FOUNDRY_STATUS_ALLOW in playwright.config.ts). */
test.describe.configure({ mode: "serial" });

const FOUNDRY = "http://127.0.0.1:4710";
let connections = 0;
let server: http.Server;
let cid: string, sessionId: string, dm: Page, percy: Page;
let discord: Awaited<ReturnType<typeof startFakeDiscord>>;

const statusLine = (page: Page) => page.getByRole("status").filter({ hasText: /World running|Foundry is up|isn't answering/ });

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  sessionId = sql(`SELECT id FROM "SessionProposal" LIMIT 1`);
  sql(`UPDATE "SessionProposal" SET format = 'ONLINE'`);
  server = http.createServer((req, res) => {
    // /running/…, /idle/…: what Foundry answers; /down/…: it hangs up.
    if (req.url?.startsWith("/down/")) return req.socket.destroy();
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify(
        req.url?.startsWith("/running/")
          ? { active: true, version: "13.345", world: "crimson-throne", system: "dnd5e", users: 2, uptime: 600 }
          : { active: false, version: "13.345" },
      ),
    );
  });
  server.on("connection", () => connections++);
  await new Promise<void>((resolve) => server.listen(4710, "127.0.0.1", resolve));
  discord = await startFakeDiscord();
  [dm, percy] = await Promise.all([login(browser, DM), login(browser, PLAYER1)]);
});

test.afterAll(async () => {
  await Promise.all([dm, percy].map((p) => p?.context().close()));
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await discord?.close();
});

test("the DM sets the Foundry address in settings", async () => {
  await go(dm, `/campaigns/${cid}/settings`);
  await dm.getByLabel("Foundry address").fill("not a web address at all");
  await dm.locator("form:has(#foundry-url)").getByRole("button", { name: "Save" }).click();
  // The browser's own check stops it first; the server would say the same.
  expect(sql(`SELECT coalesce("foundryUrl", '') FROM "Campaign"`)).toBe("");

  await dm.getByLabel("Foundry address").fill(`${FOUNDRY}/running/join`);
  await dm.locator("form:has(#foundry-url)").getByRole("button", { name: "Save" }).click();
  await expect(dm.getByText("Foundry address saved.")).toBeVisible();
  expect(sql(`SELECT "foundryUrl" FROM "Campaign"`)).toBe(`${FOUNDRY}/running/join`);
  await expect(statusLine(dm)).toHaveText("World running: crimson-throne · 2 players in");
});

test("players get Join on Foundry on online sessions, with whether a world is running", async () => {
  await go(percy, `/campaigns/${cid}/sessions/${sessionId}`);
  await expect(percy.getByRole("link", { name: "Join on Foundry" })).toHaveAttribute("href", `${FOUNDRY}/running/join`);
  await expect(statusLine(percy)).toHaveText("World running: crimson-throne · 2 players in");

  await go(percy, `/campaigns/${cid}`);
  await expect(percy.getByRole("link", { name: "Join on Foundry" })).toBeVisible();

  sql(`UPDATE "SessionProposal" SET format = 'IN_PERSON'`);
  await go(percy, `/campaigns/${cid}/sessions/${sessionId}`);
  await expect(percy.getByRole("button", { name: /I'm in/ })).toBeVisible();
  await expect(percy.getByRole("link", { name: "Join on Foundry" })).toHaveCount(0);
  sql(`UPDATE "SessionProposal" SET format = 'ONLINE'`);
});

test("it says when Foundry is up without a world, or not answering", async () => {
  sql(`UPDATE "Campaign" SET "foundryUrl" = '${FOUNDRY}/idle'`);
  await go(percy, `/campaigns/${cid}/sessions/${sessionId}`);
  await expect(statusLine(percy)).toHaveText("Foundry is up, but no world is running yet");

  sql(`UPDATE "Campaign" SET "foundryUrl" = '${FOUNDRY}/down'`);
  await go(percy, `/campaigns/${cid}/sessions/${sessionId}`);
  await expect(statusLine(percy)).toHaveText("Foundry isn't answering right now");
});

test("the status check never reaches into a private network", async ({ request }) => {
  const before = connections;
  for (const address of ["https://localhost:4710/running", "https://127.0.0.1:4710/running", "http://localhost:4710/running"]) {
    sql(`UPDATE "Campaign" SET "foundryUrl" = '${address}'`);
    await go(percy, `/campaigns/${cid}/sessions/${sessionId}`);
    await expect(percy.getByRole("link", { name: "Join on Foundry" })).toHaveAttribute("href", address); // the link still works
    await percy.waitForTimeout(500);
    await expect(statusLine(percy)).toHaveCount(0);
  }
  expect(connections).toBe(before);

  // And only members can ask.
  expect((await request.get(`/api/foundry-status?campaignId=${cid}`)).status()).toBe(401);
});

test("the bot's session posts get a Join on Foundry button", async () => {
  sql(`UPDATE "Campaign" SET "discordChannelId" = '${CHANNEL}', "foundryUrl" = '${FOUNDRY}/running'`);
  await go(dm, `/campaigns/${cid}/sessions`);
  await dm.getByRole("button", { name: "Propose a session" }).click();
  await dm.fill("#title", "Online night");
  await dm.fill("#startsAt", futureDate(5, "19:00"));
  await dm.getByRole("dialog").getByRole("button", { name: "Online" }).click();
  await dm.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(dm.getByRole("dialog")).toHaveCount(0);

  const post = () =>
    discord.requests.find((r) => r.method === "POST" && JSON.stringify(r.body?.embeds ?? "").includes("Online night"));
  await expect.poll(post).toBeTruthy();
  expect(JSON.stringify(post()!.body!.components)).toContain(`"label":"Join on Foundry","url":"${FOUNDRY}/running"`);
});
