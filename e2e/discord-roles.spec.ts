import { expect, test, type Page } from "@playwright/test";

import { DM, PLAYER1, PLAYER2, campaignId, futureDate, go, login, resetDatabase, sql, startWebhookCatcher, userId } from "./support";
import { CHANNEL, GUILD, interact, slashCommand, startFakeDiscord } from "./discord";

/** Announcements @mention a Discord role the DM picks, instead of each
 * player; anything for particular people still mentions just them. */
test.describe.configure({ mode: "serial" });

const DM_DISCORD = "400000000000000001";
const P1_DISCORD = "400000000000000002";
const RIN_DISCORD = "400000000000000003";
const ROLE = "700000000000000001";
const OTHER_ROLE = "700000000000000002";

let cid: string, dm: Page;
let discord: Awaited<ReturnType<typeof startFakeDiscord>>;

type Body = { content?: string; embeds?: { title?: string; author?: { name: string } }[]; allowed_mentions?: { users?: string[]; roles?: string[] } };
const posts = () =>
  discord.requests.filter((r) => r.method === "POST" && r.path === `/channels/${CHANNEL}/messages`).map((r) => r.body as Body);
/** The post whose embed has this title, or this announcement line above the session's title. */
const postTitled = (title: string) => posts().find((b) => b.embeds?.some((e) => e.title === title || e.author?.name === title));

/** /planner role, with Discord's details about the picked role. */
const roleCommand = (discordId: string, role?: { id: string; name: string; mentionable: boolean }) => {
  const command = slashCommand(discordId, "planner", [
    { name: "role", type: 1, options: role ? [{ name: "role", type: 8, value: role.id }] : [] },
  ]);
  return { ...command, data: { ...command.data, resolved: role ? { roles: { [role.id]: role } } : undefined } };
};
const reply = async (request: Parameters<typeof interact>[0], interaction: object) =>
  ((await interact(request, interaction)).json as { data: { content: string } }).data.content;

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
  cid = campaignId();
  discord = await startFakeDiscord();
  sql(`UPDATE "Campaign" SET "discordChannelId" = '${CHANNEL}'`);
  sql(`INSERT INTO "Account" (id, "userId", type, provider, "providerAccountId") VALUES ('acct_dm', '${userId(DM)}', 'oauth', 'discord', '${DM_DISCORD}')`);
  sql(`UPDATE "User" SET "discordUserId" = '${P1_DISCORD}' WHERE email = '${PLAYER1}'`);
  sql(`UPDATE "User" SET "discordUserId" = '${RIN_DISCORD}' WHERE email = '${PLAYER2}'`);
  dm = await login(browser, DM);
});

test.afterAll(async () => {
  await dm?.context().close();
  await discord?.close();
});

test("only the DM picks the role, and not @everyone", async ({ request }) => {
  expect(await reply(request, roleCommand(P1_DISCORD, { id: ROLE, name: "Players", mentionable: true }))).toBe(
    "Only the campaign's DM can choose who gets @mentioned.",
  );
  expect(await reply(request, roleCommand(DM_DISCORD, { id: GUILD, name: "@everyone", mentionable: true }))).toContain(
    "Pick a role, not @everyone.",
  );
  expect(sql(`SELECT coalesce("discordRoleId", '') FROM "Campaign"`)).toBe("");
});

test("the DM picks a role, and is warned if it can't be mentioned", async ({ request }) => {
  const text = await reply(request, roleCommand(DM_DISCORD, { id: ROLE, name: "Players", mentionable: false }));
  expect(text).toContain(`will now @mention <@&${ROLE}> instead of each player`);
  expect(text).toContain("isn't set to be mentionable");
  expect(sql(`SELECT "discordRoleId" || ' ' || "discordRoleName" FROM "Campaign"`)).toBe(`${ROLE} Players`);

  // A mentionable role gets no warning.
  expect(await reply(request, roleCommand(DM_DISCORD, { id: ROLE, name: "Players", mentionable: true }))).not.toContain("Heads-up");
});

test("a new session @mentions the role instead of each player", async () => {
  await proposeSession("Session 2: The Role Call", 3);
  await expect.poll(() => postTitled("Session 2: The Role Call")).toBeTruthy();
  const post = postTitled("Session 2: The Role Call")!;
  expect(post.content).toBe(`<@&${ROLE}>`);
  expect(post.allowed_mentions).toEqual({ parse: [], users: [], roles: [ROLE] });
});

test("a reminder still mentions just the players it's for", async () => {
  sql(`INSERT INTO "SessionProposal" (id, "campaignId", "proposedById", title, "startsAt", status, "updatedAt")
       VALUES ('soon', '${cid}', '${userId(DM)}', 'Tomorrow night', now() + interval '20 hours', 'PROPOSED', now())`);
  await expect.poll(() => postTitled("Reminder: Tomorrow night coming up"), { timeout: 15_000 }).toBeTruthy();
  const post = postTitled("Reminder: Tomorrow night coming up")!;
  expect(post.content).toContain(`<@${P1_DISCORD}>`);
  expect(post.content).toContain(`<@${RIN_DISCORD}>`);
  expect(post.content).not.toContain("<@&");
  expect(post.allowed_mentions?.roles).toEqual([]);
});

test("settings show the role, take a pasted ID, and can go back to each player", async () => {
  await go(dm, `/campaigns/${cid}/settings`);
  await expect(dm.getByText("Announcements @mention @Players.")).toBeVisible();

  await dm.getByLabel("@mention a role instead of each player").fill("not a role");
  await dm.getByRole("button", { name: "Save role" }).click();
  await expect(dm.getByText("That doesn't look like a role ID.")).toBeVisible();

  await dm.getByLabel("@mention a role instead of each player").fill(`<@&${OTHER_ROLE}>`);
  await dm.getByRole("button", { name: "Save role" }).click();
  await expect(dm.getByText(`Announcements @mention role ${OTHER_ROLE}.`)).toBeVisible();
  expect(sql(`SELECT "discordRoleId" || ' ' || coalesce("discordRoleName", '-') FROM "Campaign"`)).toBe(`${OTHER_ROLE} -`);

  await dm.getByRole("button", { name: "Mention each player" }).click();
  await expect(dm.getByText("Announcements @mention each player who has a Discord account on file.")).toBeVisible();
  expect(sql(`SELECT coalesce("discordRoleId", '') FROM "Campaign"`)).toBe("");
});

test("/planner role with no role goes back to each player", async ({ request }) => {
  sql(`UPDATE "Campaign" SET "discordRoleId" = '${ROLE}'`);
  expect(await reply(request, roleCommand(DM_DISCORD))).toBe(
    "Announcements for **Curse of the Crimson Throne** will @mention each player again.",
  );
  expect(sql(`SELECT coalesce("discordRoleId", '') FROM "Campaign"`)).toBe("");
});

test("the webhook @mentions the role too", async () => {
  const webhook = await startWebhookCatcher();
  try {
    sql(`UPDATE "Campaign" SET "discordChannelId" = NULL, "discordWebhookUrl" = '${webhook.url}', "discordRoleId" = '${ROLE}'`);
    await proposeSession("Session 3: By Webhook", 5);
    await expect.poll(() => webhook.texts().find((t) => t.includes("Session 3: By Webhook"))).toBeTruthy();
    const post = JSON.parse(webhook.texts().find((t) => t.includes("Session 3: By Webhook"))!) as Body;
    expect(post.content).toBe(`<@&${ROLE}>`);
  } finally {
    await webhook.close();
  }
});
