import { expect, test, type Page } from "@playwright/test";

import {
  DM,
  PLAYER1,
  PLAYER2,
  futureDate,
  go,
  login,
  resetDatabase,
  sql,
  userId,
  confirmDialog,
} from "./support";
import { CHANNEL, buttonClick, interact, startFakeDiscord } from "./discord";

/** One-shots: anyone runs one, anyone with an account claims a seat (in the
 * app, from Discord, or with the invite link), a waitlist fills free seats
 * by itself, and the DM manages the seats. Discord is faked as in
 * discord-bot.spec.ts. */
test.describe.configure({ mode: "serial" });

const WREN = "wren@example.com";
const THEO = "theo@example.com";
const WREN_DISCORD = "500000000000000004";
const THEO_DISCORD = "500000000000000005";
const PERCY_DISCORD = "500000000000000002";
const STRANGER_DISCORD = "500000000000000009";
const NAME = "The Sunless Citadel";

let dm: Page, percy: Page, rin: Page, wren: Page, theo: Page;
let discord: Awaited<ReturnType<typeof startFakeDiscord>>;
let shot = "";

type Reply = { data: { content?: string; flags?: number; components?: { components: { label?: string; url?: string }[] }[] } };
const click = async (request: Parameters<typeof interact>[0], discordId: string, customId: string) =>
  (await interact(request, buttonClick(discordId, customId))).json as Reply;

const board = (page: Page, name = NAME) => page.getByRole("article", { name });
const seated = (id = shot) =>
  sql(`SELECT coalesce(string_agg(u.name, ', ' ORDER BY m."joinedAt"), '') FROM "CampaignMember" m
       JOIN "User" u ON u.id = m."userId" WHERE m."campaignId" = '${id}' AND m.role = 'PLAYER'`);
const waiting = (id = shot) =>
  sql(`SELECT coalesce(string_agg(u.name, ', ' ORDER BY w.position), '') FROM "OneShotWaitlist" w
       JOIN "User" u ON u.id = w."userId" WHERE w."campaignId" = '${id}'`);
const notes = (type: string) =>
  sql(`SELECT coalesce(string_agg(u.name || ': ' || n.title, ' | ' ORDER BY u.name, n."createdAt"), '')
       FROM "Notification" n JOIN "User" u ON u.id = n."recipientId" WHERE n.type = '${type}'`);
const channelPosts = () => discord.requests.filter((r) => r.method === "POST" && r.path === `/channels/${CHANNEL}/messages`);
const lastEdit = () => discord.requests.filter((r) => r.method === "PATCH").at(-1)?.body as
  | { embeds: { fields: { name: string; value: string }[] }[]; components: { components: { label: string; disabled?: boolean }[] }[] }
  | undefined;

function newUser(email: string, name: string, discordId: string) {
  sql(`INSERT INTO "User" (id, email, name, "passwordHash", "discordUserId", "createdAt", "updatedAt")
       SELECT 'u_' || md5('${email}'), '${email}', '${name}', "passwordHash", '${discordId}', now(), now()
       FROM "User" WHERE email = '${DM}'`);
}
const linkDiscord = (email: string, discordId: string) =>
  sql(`INSERT INTO "Account" (id, "userId", type, provider, "providerAccountId")
       VALUES ('acct_${discordId}', '${userId(email)}', 'oauth', 'discord', '${discordId}')`);

async function postOneShot(page: Page, fields: { name: string; seats: string; day: number; post?: boolean }) {
  await go(page, "/one-shots/new");
  await page.getByLabel("Name").fill(fields.name);
  await page.getByLabel("The pitch").fill("A **dungeon** crawl under a sunken fortress.");
  await page.getByLabel("Starts").fill(futureDate(fields.day, "18:00"));
  await page.getByLabel("Seats").fill(fields.seats);
  await page.getByLabel("Characters (optional)").fill("Level 3, pregens provided");
  if (fields.post === false) await page.getByLabel("Announce it on Discord").selectOption({ label: "Don't post it on Discord" });
  await page.getByRole("button", { name: "Post the one-shot" }).click();
  await expect(page.getByText("One-shot posted. Everyone's been told.")).toBeVisible();
  await page.waitForURL(/\/campaigns\/[^/]+$/);
  return page.url().split("/").at(-1)!;
}

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  discord = await startFakeDiscord();
  sql(`UPDATE "Campaign" SET "discordChannelId" = '${CHANNEL}'`);
  newUser(WREN, "Wren Wizard", WREN_DISCORD);
  newUser(THEO, "Theo Tank", THEO_DISCORD);
  linkDiscord(THEO, THEO_DISCORD);
  linkDiscord(PLAYER1, PERCY_DISCORD);
  [dm, percy, rin, wren, theo] = await Promise.all([DM, PLAYER1, PLAYER2, WREN, THEO].map((e) => login(browser, e)));
});

test.afterAll(async () => {
  await discord?.close();
  await Promise.all([dm, percy, rin, wren, theo].map((p) => p?.context().close()));
});

test("anyone can run a one-shot: everyone is told, and the bot announces it", async () => {
  // Percy runs no campaign the bot posts in, so there's nowhere to announce it.
  await go(percy, "/one-shots/new");
  await expect(percy.getByLabel("Name")).toBeVisible();
  await expect(percy.getByLabel("Announce it on Discord")).toHaveCount(0);

  shot = await postOneShot(dm, { name: NAME, seats: "2", day: 10 });
  await expect(dm.getByText("One-shot", { exact: true })).toBeVisible();
  await expect(dm.getByRole("region", { name: "Seats" })).toContainText("Seats (0/2)");
  expect(sql(`SELECT kind || ' ' || seats || ' ' || "characterNote" FROM "Campaign" WHERE id = '${shot}'`)).toBe(
    "ONE_SHOT 2 Level 3, pregens provided",
  );
  expect(sql(`SELECT status FROM "SessionProposal" WHERE "campaignId" = '${shot}'`)).toBe("CONFIRMED");

  expect(notes("ONE_SHOT_POSTED")).toBe(
    ["Percy Player", "Rin Rogue", "Theo Tank", "Wren Wizard"].map((n) => `${n}: Dana the DM is running a one-shot: ${NAME}`).join(" | "),
  );

  await expect.poll(() => channelPosts().length).toBe(1);
  const post = channelPosts()[0].body as {
    embeds: { author: { name: string }; title: string; description: string; fields: { name: string; value: string }[] }[];
    components: { components: { label: string; custom_id?: string; url?: string }[] }[];
  };
  expect(post.embeds[0].author.name).toBe("New one-shot");
  expect(post.embeds[0].title).toBe(NAME);
  expect(post.embeds[0].description).toContain("**2 seats left**: claim one below.");
  expect(post.embeds[0].description).toContain("**Characters:** Level 3, pregens provided");
  expect(post.embeds[0].fields[0]).toMatchObject({ name: "Seats (0/2)", value: "—" });
  expect(post.components[0].components.map((c) => c.label)).toEqual(["Claim a seat", "Can't make it anymore", "Open in planner"]);
  expect(post.components[0].components[0].custom_id).toBe(`seat:${shot}:take`);
  expect(post.components[0].components[2].url).toMatch(new RegExp(`/one-shots#${shot}$`));

  // It's not one of the DM's campaigns.
  await go(dm, "/campaigns");
  await expect(dm.getByText(NAME)).toHaveCount(0);
});

test("players claim seats on the board; once it's full, they join the waitlist", async () => {
  for (const page of [percy, rin]) {
    await go(page, "/one-shots");
    await board(page).getByRole("button", { name: "Claim a seat" }).click();
    await expect(page.getByText("You've got a seat!")).toBeVisible();
    await expect(board(page)).toContainText("You have a seat.");
  }
  expect(seated()).toBe("Percy Player, Rin Rogue");
  // The seat is their RSVP.
  expect(sql(`SELECT string_agg(r.status::text, ',') FROM "Rsvp" r JOIN "SessionProposal" s ON s.id = r."sessionProposalId" WHERE s."campaignId" = '${shot}'`)).toBe("YES,YES");

  await go(wren, "/one-shots");
  await expect(board(wren).getByText("Full", { exact: true })).toBeVisible();
  await board(wren).getByRole("button", { name: "Join the waitlist" }).click();
  await expect(wren.getByText("It's full, so you're #1 on the waitlist.")).toBeVisible();
  await expect(board(wren)).toContainText("You're #1 on the waitlist.");
  expect(waiting()).toBe("Wren Wizard");

  await expect.poll(() => lastEdit()?.embeds[0].fields.map((f) => `${f.name}: ${f.value}`)).toEqual([
    "Seats (2/2): Percy Player, Rin Rogue",
    "Waitlist (1): Wren Wizard",
  ]);
  expect(lastEdit()!.components[0].components[0].label).toBe("Join the waitlist");

  // The DM hears about each seat taken.
  expect(notes("MEMBER_JOINED")).toBe(`Dana the DM: Percy Player claimed a seat in ${NAME} | Dana the DM: Rin Rogue claimed a seat in ${NAME}`);

  // It's on their dashboards; others are told there are seats elsewhere.
  await go(percy, "/dashboard");
  await expect(percy.getByRole("region", { name: "One-shots" }).getByText("Seated")).toBeVisible();
  await go(wren, "/dashboard");
  await expect(wren.getByRole("region", { name: "One-shots" }).getByText("Waitlist #1")).toBeVisible();

  // RSVPs don't apply: the session page has no RSVP buttons for players.
  const sessionId = sql(`SELECT id FROM "SessionProposal" WHERE "campaignId" = '${shot}'`);
  await go(percy, `/campaigns/${shot}/sessions/${sessionId}`);
  await expect(percy.getByText("One-shot", { exact: true })).toBeVisible();
  await expect(percy.getByRole("button", { name: "Maybe" })).toHaveCount(0);
});

test("when two people click for the last seat at once, only one gets it", async () => {
  const id = await postOneShot(dm, { name: "Tomb of One", seats: "1", day: 12, post: false });
  await Promise.all([go(theo, "/one-shots"), go(wren, "/one-shots")]);
  await Promise.all([theo, wren].map((p) => board(p, "Tomb of One").getByRole("button", { name: "Claim a seat" }).click()));
  await expect.poll(() => seated(id).split(", ").filter(Boolean).length).toBe(1);
  await expect.poll(() => waiting(id).split(", ").filter(Boolean).length).toBe(1);
  expect([seated(id), waiting(id)].sort()).toEqual(["Theo Tank", "Wren Wizard"]);
});

test("giving up a seat hands it to the first on the waitlist, who's told everywhere", async () => {
  const before = channelPosts().length;
  await go(rin, `/campaigns/${shot}`);
  await rin.getByRole("button", { name: "Give up my seat" }).click();
  await rin.getByRole("button", { name: "Yes, give it up" }).click();
  await expect(rin.getByText("You gave up your seat.")).toBeVisible();

  expect(seated()).toBe("Percy Player, Wren Wizard");
  expect(waiting()).toBe("");
  expect(notes("ONE_SHOT_SEAT")).toBe(`Wren Wizard: You got a seat in ${NAME}`);
  expect(sql(`SELECT title FROM "Notification" WHERE type = 'MEMBER_LEFT'`)).toBe(`Rin Rogue gave up their seat in ${NAME}`);
  expect(sql(`SELECT title FROM "Notification" WHERE type = 'MEMBER_JOINED' ORDER BY "createdAt" DESC LIMIT 1`)).toBe(
    `Wren Wizard got a seat from the waitlist in ${NAME}`,
  );

  // A ping for Wren, as a reply to the one-shot's post.
  await expect.poll(() => channelPosts().length).toBe(before + 1);
  const reply = channelPosts().at(-1)!.body as { content: string; message_reference?: { message_id: string }; embeds: { title: string }[] };
  expect(reply.content).toBe(`<@${WREN_DISCORD}>`);
  expect(reply.message_reference?.message_id).toBeTruthy();
  expect(reply.embeds[0].title).toBe("A seat came free");

  // Wren took Rin's seat, so it's full again for anyone else.
  await go(rin, "/one-shots");
  await expect(board(rin).getByRole("button", { name: "Join the waitlist" })).toBeVisible();
});

test("Discord buttons claim a seat, join the waitlist, and give it up", async ({ request }) => {
  // Someone whose Discord isn't linked to an account is sent to sign in.
  const stranger = await click(request, STRANGER_DISCORD, `seat:${shot}:take`);
  expect(stranger.data.flags).toBe(64);
  expect(stranger.data.content).toContain("sign in to the planner with your Discord account once");
  expect(stranger.data.components?.[0].components[0].url).toMatch(/\/one-shots$/);

  // Rin's seat went to Wren, so it's full: Theo waits.
  const theoTake = await click(request, THEO_DISCORD, `seat:${shot}:take`);
  expect(theoTake.data.content).toBe(
    `It's full, so you're **#1 on the waitlist** for **${NAME}**. You'll get a seat, and a ping, as soon as one comes free.`,
  );
  expect(waiting()).toBe("Theo Tank");

  // RSVP buttons don't work on a one-shot.
  const sessionId = sql(`SELECT id FROM "SessionProposal" WHERE "campaignId" = '${shot}'`);
  expect((await click(request, PERCY_DISCORD, `rsvp:${sessionId}:NO`)).data.content).toBe(
    "In a one-shot, your seat is your RSVP. If you can't make it, give up your seat.",
  );

  const percyLeaves = await click(request, PERCY_DISCORD, `seat:${shot}:leave`);
  expect(percyLeaves.data.content).toBe(`You gave up your seat in **${NAME}**. Thanks for letting someone else have it!`);
  expect(seated()).toBe("Wren Wizard, Theo Tank");
  expect((await click(request, THEO_DISCORD, `seat:${shot}:take`)).data.content).toBe(`You already have a seat in **${NAME}**.`);
  expect((await click(request, PERCY_DISCORD, `seat:${shot}:leave`)).data.content).toBe(`You don't have a seat in **${NAME}**.`);
});

test("the DM reorders and trims the waitlist, and more seats fill from it", async () => {
  for (const page of [percy, rin]) {
    await go(page, "/one-shots");
    await board(page).getByRole("button", { name: "Join the waitlist" }).click();
    await expect(page.getByText(/on the waitlist\.$/)).toBeVisible();
  }
  expect(waiting()).toBe("Percy Player, Rin Rogue");

  await go(dm, `/campaigns/${shot}`);
  const list = dm.getByRole("list", { name: "Waitlist" });
  await list.getByRole("button", { name: "Move Rin Rogue up" }).click();
  await expect(dm.getByText("Moved Rin Rogue up.")).toBeVisible();
  expect(waiting()).toBe("Rin Rogue, Percy Player");
  await list.getByRole("button", { name: "Take Percy Player off the waitlist" }).click();
  await expect(dm.getByText("Percy Player is off the waitlist.")).toBeVisible();
  expect(waiting()).toBe("Rin Rogue");

  await go(dm, `/campaigns/${shot}/settings`);
  const form = dm.getByRole("form", { name: "Seats and sign-ups" });
  await form.getByLabel("Seats").fill("1");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(dm.getByText("2 players already have seats. Remove someone first if there should be fewer.")).toBeVisible();
  await form.getByLabel("Seats").fill("3");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(dm.getByText("One-shot saved.")).toBeVisible();
  expect(seated()).toBe("Wren Wizard, Theo Tank, Rin Rogue");
  expect(notes("ONE_SHOT_SEAT")).toContain(`Rin Rogue: You got a seat in ${NAME}`);
});

test("removing a player frees their seat; they can't sign up again", async () => {
  await go(percy, "/one-shots");
  await board(percy).getByRole("button", { name: "Join the waitlist" }).click();
  await expect(percy.getByText("It's full, so you're #1 on the waitlist.")).toBeVisible();

  await go(dm, `/campaigns/${shot}/members`);
  await dm.getByRole("button", { name: "Remove Theo Tank" }).click();
  await confirmDialog(dm, "Remove");
  await expect.poll(() => seated()).toBe("Wren Wizard, Rin Rogue, Percy Player");

  await go(theo, "/one-shots");
  await expect(board(theo)).toHaveCount(0);
});

test("the invite link claims a seat, or a place in line", async () => {
  const code = sql(`SELECT "inviteCode" FROM "Campaign" WHERE id = '${shot}'`);
  sql(`DELETE FROM "CampaignMember" WHERE "campaignId" = '${shot}' AND "userId" = '${userId(PLAYER1)}'`);
  sql(`UPDATE "Campaign" SET seats = 2 WHERE id = '${shot}'`); // Wren and Rin: full
  await go(percy, `/invite/${code}`);
  await percy.getByRole("button", { name: "Join as Player" }).click();
  await percy.waitForURL(/\/one-shots/);
  await expect(board(percy)).toContainText("You're #1 on the waitlist.");
});

test("sign-ups close when the DM says, and when it's played it's in the past", async ({ request }) => {
  const id = sql(`SELECT id FROM "Campaign" WHERE name = 'Tomb of One'`);
  sql(`UPDATE "Campaign" SET "signupClosesAt" = now() - interval '1 minute' WHERE id = '${id}'`);
  sql(`DELETE FROM "CampaignMember" WHERE "campaignId" = '${id}' AND role = 'PLAYER'`);
  await go(rin, "/one-shots");
  await expect(board(rin, "Tomb of One")).toContainText("Sign-ups for this one-shot are closed.");
  await expect(board(rin, "Tomb of One").getByRole("button", { name: "Claim a seat" })).toHaveCount(0);
  expect((await click(request, PERCY_DISCORD, `seat:${id}:take`)).data.content).toBe("Sign-ups for this one-shot are closed.");

  sql(`UPDATE "SessionProposal" SET "startsAt" = now() - interval '5 hours', "durationMinutes" = 180 WHERE "campaignId" = '${shot}'`);
  await go(wren, "/one-shots");
  const past = wren.getByRole("region", { name: "Past one-shots" });
  await expect(past.getByRole("article", { name: NAME })).toBeVisible();
  await expect(past.getByText("Played")).toBeVisible();
  await expect(past.getByRole("button")).toHaveCount(0);
  expect(sql(`SELECT status FROM "SessionProposal" WHERE "campaignId" = '${shot}'`)).toBe("COMPLETED");
});
