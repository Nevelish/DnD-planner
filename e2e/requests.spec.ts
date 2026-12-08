import { expect, test, type Locator, type Page } from "@playwright/test";

import { DM, PLAYER1, PLAYER2, campaignId, fetchHtml, go, login, resetDatabase, sql } from "./support";
import { CHANNEL, startFakeDiscord } from "./discord";

/** Downtime and questions to the DM: private between one player and the
 * DM, never posted to Discord, picked up at a session or answered. */
test.describe.configure({ mode: "serial" });

let dm: Page, percy: Page, rin: Page;
let cid = "", sessionId = "";
let discord: Awaited<ReturnType<typeof startFakeDiscord>>;

const DOWNTIME = "I spend the week studying the stolen ledger for names.";
const QUESTION = "Does the harbourmaster owe Thistle a favour?";

const notes = (type: string) =>
  sql(`SELECT coalesce(string_agg(u.name || ': ' || n.title, ' | ' ORDER BY n."createdAt"), '')
       FROM "Notification" n JOIN "User" u ON u.id = n."recipientId" WHERE n.type = '${type}'`);
const statusOf = (body: string) => sql(`SELECT status FROM "DmRequest" WHERE body = '${body.replace(/'/g, "''")}'`);
const item = (page: Page | Locator, text: string) => page.getByRole("listitem").filter({ hasText: text });

async function send(page: Page, kind: "Downtime" | "Question", text: string) {
  await go(page, `/campaigns/${cid}/requests`);
  await page.getByRole("button", { name: kind, exact: true }).click();
  await page.getByRole("textbox", { name: kind === "Downtime" ? "Your downtime" : "Your question" }).fill(text);
  await page.getByRole("button", { name: "Send to the DM" }).click();
  await expect(page.getByText("Sent to the DM. You'll be told when they answer.")).toBeVisible();
}

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  sessionId = sql(`SELECT id FROM "SessionProposal" LIMIT 1`);
  discord = await startFakeDiscord();
  // Even with the bot connected and every event switched on, these stay private.
  sql(`UPDATE "Campaign" SET "discordChannelId" = '${CHANNEL}',
       "discordWebhookEvents" = array_cat("discordWebhookEvents", ARRAY['DM_REQUEST_SENT', 'DM_REQUEST_ANSWERED']::"NotificationType"[])`);
  [dm, percy, rin] = await Promise.all([DM, PLAYER1, PLAYER2].map((e) => login(browser, e)));
});

test.afterAll(async () => {
  await discord?.close();
  await Promise.all([dm, percy, rin].map((p) => p?.context().close()));
});

test("a player sends the DM downtime and a question; only the DM is told", async () => {
  await send(percy, "Downtime", DOWNTIME);
  await send(percy, "Question", QUESTION);
  const mine = percy.getByRole("region", { name: "What you've sent" });
  await expect(item(mine, DOWNTIME)).toContainText("Waiting for the DM");
  await expect(item(mine, QUESTION)).toContainText("Question");

  expect(notes("DM_REQUEST_SENT")).toBe(
    "Dana the DM: Percy Player sent you a downtime request | Dana the DM: Percy Player asked you a question",
  );
  await percy.waitForTimeout(500);
  expect(discord.requests.filter((r) => r.method === "POST")).toEqual([]);

  // The DM sees how many are waiting, on the tab and the overview.
  await go(dm, `/campaigns/${cid}`);
  await expect(dm.getByRole("link", { name: "Requests (2)" })).toBeVisible();
  await expect(dm.getByText("2 player requests are waiting")).toBeVisible();
});

test("other players never see it, and the DM can't send one", async () => {
  await go(rin, `/campaigns/${cid}/requests`);
  await expect(rin.getByText("Ask the DM", { exact: true })).toBeVisible();
  await expect(rin.getByText("What you've sent")).toHaveCount(0);
  for (const path of [`/campaigns/${cid}/requests`, `/campaigns/${cid}`, `/campaigns/${cid}/sessions/${sessionId}`]) {
    const html = await fetchHtml(rin, path);
    expect(html).not.toContain("stolen ledger");
    expect(html).not.toContain("harbourmaster");
  }
  await go(dm, `/campaigns/${cid}/requests`);
  await expect(dm.getByRole("button", { name: "Send to the DM" })).toHaveCount(0);
});

test("until the DM picks it up, the player can change or withdraw it", async () => {
  await go(percy, `/campaigns/${cid}/requests`);
  const question = item(percy, QUESTION);
  await question.getByRole("button", { name: "Edit" }).click();
  await question.getByLabel("Change your request").fill(`${QUESTION} And her ship?`);
  await question.getByRole("button", { name: "Save" }).click();
  await expect(percy.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(item(percy, "And her ship?")).toBeVisible();

  await item(percy, "And her ship?").getByRole("button", { name: "Withdraw" }).click();
  await expect(percy.getByText("Withdrawn.")).toBeVisible();
  expect(sql(`SELECT count(*) FROM "DmRequest"`)).toBe("1");
});

test("the DM saves it for the next session, where it's with their prep", async () => {
  await send(percy, "Question", QUESTION);
  await go(dm, `/campaigns/${cid}/requests`);
  const waiting = dm.getByRole("region", { name: "Waiting for you" });
  await item(waiting, DOWNTIME).getByRole("button", { name: "Save for next session" }).click();
  await expect(dm.getByText("Saved for the next session.")).toBeVisible();
  expect(statusOf(DOWNTIME)).toBe("NEXT_SESSION");
  expect(notes("DM_REQUEST_ANSWERED")).toBe("Percy Player: The DM will pick up your downtime at the next session");

  await go(percy, `/campaigns/${cid}/requests`);
  await expect(item(percy, DOWNTIME)).toContainText("The DM will pick this up at the session on");
  await expect(item(percy, DOWNTIME).getByRole("button", { name: "Edit" })).toHaveCount(0);

  await go(dm, `/campaigns/${cid}/sessions/${sessionId}`);
  const card = dm.locator("#requests");
  await expect(card.getByText("Downtime and questions")).toBeVisible();
  await expect(item(card, DOWNTIME)).toContainText("Percy Player");
  await item(card, DOWNTIME).getByRole("button", { name: "Mark as done" }).click();
  await expect(dm.getByText("Marked as done.")).toBeVisible();
  expect(statusOf(DOWNTIME)).toBe("RESOLVED");
  expect(notes("DM_REQUEST_ANSWERED")).toContain("Percy Player: The DM has dealt with your downtime");

  // Players' session page doesn't show it.
  await go(percy, `/campaigns/${cid}/sessions/${sessionId}`);
  await expect(percy.locator("#requests")).toHaveCount(0);
});

test("the DM answers, and the player reads the answer", async () => {
  await go(dm, `/campaigns/${cid}/requests`);
  await item(dm, QUESTION).getByRole("button", { name: "Answer" }).click();
  await dm.getByLabel("Your answer").fill("She's **Captain Vex**. Thistle saw her once in Riddleport.");
  await dm.getByRole("button", { name: "Send answer" }).click();
  await expect(dm.getByText("Answer sent to Percy Player.")).toBeVisible();
  await expect(dm.getByRole("region", { name: "Done" })).toContainText("Captain Vex");
  await expect(dm.getByRole("link", { name: "Requests", exact: true })).toBeVisible();
  expect(notes("DM_REQUEST_ANSWERED")).toContain("Percy Player: The DM answered your question");

  await go(percy, `/campaigns/${cid}/requests`);
  await expect(item(percy, QUESTION)).toContainText("Answered");
  await expect(item(percy, QUESTION).getByText("Captain Vex")).toBeVisible();

  // Nothing was ever posted.
  expect(discord.requests.filter((r) => r.method === "POST")).toEqual([]);
});

test("with no session coming up, there's nothing to save it for", async () => {
  sql(`UPDATE "SessionProposal" SET status = 'CANCELLED'`);
  await send(percy, "Downtime", "Crafting a +1 dagger.");
  await go(dm, `/campaigns/${cid}/requests`);
  await item(dm, "Crafting").getByRole("button", { name: "Save for next session" }).click();
  await expect(dm.getByText("There's no upcoming session yet. Propose one first, or answer it now.")).toBeVisible();
  expect(statusOf("Crafting a +1 dagger.")).toBe("OPEN");
});
