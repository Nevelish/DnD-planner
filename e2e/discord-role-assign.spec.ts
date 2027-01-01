import { expect, test, type Page } from "@playwright/test";

import {
  DM,
  PASSWORD,
  PLAYER2,
  campaignId,
  go,
  login,
  resetDatabase,
  sql,
  userId,
  confirmDialog,
} from "./support";
import { CHANNEL, GUILD, buttonClick, interact, startFakeDiscord } from "./discord";

/** With the campaign's role set and "Give this role…" on, the bot gives
 * the role to players who join from Discord, and takes it back when they
 * leave or are removed. */
test.describe.configure({ mode: "serial" });

const ROLE = "700000000000000001";
const AUTO = "500000000000000001";
const LINKER = "500000000000000002";
const RIN_DISCORD = "400000000000000003";

let cid: string, sessionId: string, dm: Page;
let discord: Awaited<ReturnType<typeof startFakeDiscord>>;

const roleCalls = (method: "PUT" | "DELETE", discordId: string) =>
  discord.requests.filter((r) => r.method === method && r.path === `/guilds/${GUILD}/members/${discordId}/roles/${ROLE}`);
const addOutsider = (email: string, name: string, discordId: string) => {
  sql(`INSERT INTO "User" (id, email, name, "passwordHash", "createdAt", "updatedAt")
       SELECT 'u_' || md5('${email}'), '${email}', '${name}', "passwordHash", now(), now() FROM "User" WHERE email = '${DM}'`);
  sql(`INSERT INTO "Account" (id, "userId", type, provider, "providerAccountId")
       VALUES ('acct_${discordId}', '${userId(email)}', 'oauth', 'discord', '${discordId}')`);
};
type Reply = { data: { content: string; components?: { components: { url?: string }[] }[] } };

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  sessionId = sql(`SELECT id FROM "SessionProposal" LIMIT 1`);
  discord = await startFakeDiscord();
  // Connected before servers were remembered: the bot looks it up from the channel.
  sql(`UPDATE "Campaign" SET "discordChannelId" = '${CHANNEL}', "discordAutoJoin" = true, "discordRoleId" = '${ROLE}', "discordRoleName" = 'Players'`);
  sql(`INSERT INTO "Account" (id, "userId", type, provider, "providerAccountId") VALUES ('acct_rin', '${userId(PLAYER2)}', 'oauth', 'discord', '${RIN_DISCORD}')`);
  dm = await login(browser, DM);
});

test.afterAll(async () => {
  await dm?.context().close();
  await discord?.close();
});

test("while it's off, joining from Discord doesn't touch roles", async ({ request }) => {
  const reply = (await interact(request, buttonClick("500000000000000009", `rsvp:${sessionId}:YES`, { name: "Offy" }))).json as Reply;
  expect(reply.data.content).toContain("Welcome to **Curse of the Crimson Throne**!");
  expect(discord.requests.filter((r) => r.path.startsWith("/guilds/"))).toHaveLength(0);
});

test("the DM turns it on in settings", async () => {
  await go(dm, `/campaigns/${cid}/settings`);
  await dm.getByLabel("Give this role to players who join from Discord").check();
  await expect(dm.getByText("Players who join from Discord will get the role.")).toBeVisible();
  expect(sql(`SELECT "discordAssignRole" FROM "Campaign"`)).toBe("t");
  // The bot's invite link now asks for Manage Roles too.
  const invite = await dm.getByRole("link", { name: /Add the bot to another server/ }).getAttribute("href");
  const MANAGE_ROLES = 268435456;
  expect(Number(new URL(invite!).searchParams.get("permissions")) & MANAGE_ROLES).toBe(MANAGE_ROLES);
});

test("someone joining by answering in the channel gets the role", async ({ request }) => {
  const reply = (await interact(request, buttonClick(AUTO, `rsvp:${sessionId}:YES`, { name: "Autumn" }))).json as Reply;
  expect(reply.data.content).toContain("Welcome to **Curse of the Crimson Throne**!");
  await expect.poll(() => roleCalls("PUT", AUTO).length).toBe(1);
  // The server was looked up from the channel, and is remembered.
  expect(sql(`SELECT "discordGuildId" FROM "Campaign"`)).toBe(GUILD);

  // Answering again as a member doesn't hand it out again.
  await interact(request, buttonClick(AUTO, `rsvp:${sessionId}:MAYBE`, { name: "Autumn" }));
  expect(roleCalls("PUT", AUTO)).toHaveLength(1);
});

test("someone joining through the bot's join link gets the role", async ({ request, browser }) => {
  sql(`UPDATE "Campaign" SET "discordAutoJoin" = false`);
  addOutsider("linker@example.com", "Lin Linker", LINKER);
  const reply = (await interact(request, buttonClick(LINKER, `rsvp:${sessionId}:YES`))).json as Reply;
  const url = new URL(reply.data.components![0].components[0].url!);

  const linker = await login(browser, "linker@example.com", { password: PASSWORD });
  await go(linker, url.pathname + url.search);
  await linker.getByRole("button", { name: "Join and save my answer" }).click();
  await linker.waitForURL(`**/sessions/${sessionId}`);
  await expect.poll(() => roleCalls("PUT", LINKER).length).toBe(1);
  await linker.context().close();
});

test("leaving the campaign takes the role back", async ({ browser }) => {
  const linker = await login(browser, "linker@example.com", { password: PASSWORD });
  await go(linker, `/campaigns/${cid}/members`);
  await linker.getByRole("button", { name: "Leave", exact: true }).click();
  await linker.waitForURL("**/campaigns");
  await expect.poll(() => roleCalls("DELETE", LINKER).length).toBe(1);
  await linker.context().close();
});

test("being removed takes it back, unless another campaign gives the same role", async () => {
  // Rin also plays in a second campaign on the same server with the same role.
  sql(`INSERT INTO "Campaign" (id, name, "ownerId", "inviteCode", "discordRoleId", "discordAssignRole", "discordGuildId", "updatedAt")
       VALUES ('second', 'Second table', '${userId(DM)}', 'second-code', '${ROLE}', true, '${GUILD}', now())`);
  sql(`INSERT INTO "CampaignMember" (id, "campaignId", "userId", role, "joinedAt") VALUES
       ('second_dm', 'second', '${userId(DM)}', 'DM', now()), ('second_rin', 'second', '${userId(PLAYER2)}', 'PLAYER', now())`);

  await go(dm, `/campaigns/${cid}/members`);
  await dm.getByRole("button", { name: "Remove Rin Rogue" }).click();
  await confirmDialog(dm, "Remove");
  await expect(dm.getByText("Member removed.")).toBeVisible();
  await dm.waitForTimeout(1000); // the role is taken back in the background; give it time to (not) happen
  expect(roleCalls("DELETE", RIN_DISCORD)).toHaveLength(0);

  await go(dm, `/campaigns/second/members`);
  await dm.getByRole("button", { name: "Remove Rin Rogue" }).click();
  await confirmDialog(dm, "Remove");
  await expect(dm.getByText("Member removed.")).toBeVisible();
  await expect.poll(() => roleCalls("DELETE", RIN_DISCORD).length).toBe(1);
});
