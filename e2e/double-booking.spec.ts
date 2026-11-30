import { expect, test, type Page } from "@playwright/test";

import { DM, PLAYER1, PLAYER2, campaignId, go, login, resetDatabase, sql, userId } from "./support";
import { CHANNEL, buttonClick, interact, startFakeDiscord } from "./discord";

/** A heads-up when answering a session that overlaps another one you're
 * already booked for, in any of your campaigns. Only a warning: the answer
 * is still saved. */
test.describe.configure({ mode: "serial" });

const RIN_DISCORD = "400000000000000003";

let cid: string, s1: string;
let percy: Page, rin: Page;
let discord: Awaited<ReturnType<typeof startFakeDiscord>>;

const warning = (page: Page) => page.getByRole("alert").filter({ hasText: /This overlaps/ });

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  s1 = sql(`SELECT id FROM "SessionProposal" LIMIT 1`); // next week 19:00–22:00; Percy said Yes

  // A second campaign that Rin runs and Percy plays in, with a session an
  // hour into Session 1, and one the next day.
  const percyId = userId(PLAYER1);
  const rinId = userId(PLAYER2);
  sql(`INSERT INTO "Campaign" (id, name, "ownerId", "inviteCode", "updatedAt") VALUES ('tomb', 'Tomb of Annihilation', '${rinId}', 'tomb-code', now())`);
  sql(`INSERT INTO "CampaignMember" (id, "campaignId", "userId", role, "joinedAt") VALUES
       ('tomb_dm', 'tomb', '${rinId}', 'DM', now()), ('tomb_percy', 'tomb', '${percyId}', 'PLAYER', now())`);
  sql(`INSERT INTO "SessionProposal" (id, "campaignId", "proposedById", title, "startsAt", "durationMinutes", status, "updatedAt")
       SELECT 'clash', 'tomb', '${rinId}', 'Into the jungle', "startsAt" + interval '1 hour', 180, 'PROPOSED'::"SessionProposalStatus", now() FROM "SessionProposal" WHERE id = '${s1}'
       UNION ALL
       SELECT 'nextday', 'tomb', '${rinId}', 'The next day', "startsAt" + interval '1 day', 180, 'PROPOSED'::"SessionProposalStatus", now() FROM "SessionProposal" WHERE id = '${s1}'`);

  discord = await startFakeDiscord();
  sql(`UPDATE "Campaign" SET "discordChannelId" = '${CHANNEL}' WHERE id = '${cid}'`);
  sql(`INSERT INTO "Account" (id, "userId", type, provider, "providerAccountId") VALUES ('acct_rin', '${rinId}', 'oauth', 'discord', '${RIN_DISCORD}')`);

  [percy, rin] = await Promise.all([login(browser, PLAYER1), login(browser, PLAYER2)]);
});

test.afterAll(async () => {
  await Promise.all([percy, rin].map((page) => page?.context().close()));
  await discord?.close();
});

test("answering a session that overlaps one you're in for warns, and still saves", async () => {
  await go(percy, "/campaigns/tomb/sessions/clash");
  await expect(warning(percy)).toContainText("This overlaps another session");
  await expect(warning(percy)).toContainText("Session 1: Into the Dungeon (Curse of the Crimson Throne)");
  await expect(warning(percy)).toContainText("which you said you're in for.");
  await expect(warning(percy).getByRole("link", { name: "Session 1: Into the Dungeon" })).toHaveAttribute(
    "href",
    `/campaigns/${cid}/sessions/${s1}`,
  );

  await percy.getByRole("button", { name: "Yes, I'm in" }).click();
  await expect(percy.getByText("You're in! It overlaps Session 1: Into the Dungeon (Curse of the Crimson Throne), though.")).toBeVisible();
  expect(sql(`SELECT status FROM "Rsvp" WHERE "sessionProposalId" = 'clash'`)).toBe("YES");
});

test("the other session warns too, on its page and the campaign overview", async () => {
  await go(percy, `/campaigns/${cid}/sessions/${s1}`);
  await expect(warning(percy)).toContainText("Into the jungle (Tomb of Annihilation)");
  await expect(warning(percy)).toContainText("which you said you're in for.");
  await go(percy, `/campaigns/${cid}`);
  await expect(warning(percy)).toContainText("Into the jungle (Tomb of Annihilation)");
});

test("sessions that don't overlap don't warn", async () => {
  await go(percy, "/campaigns/tomb/sessions/nextday");
  await expect(percy.getByRole("button", { name: "Yes, I'm in" })).toBeVisible();
  await expect(warning(percy)).toHaveCount(0);
});

test("the DM of the other campaign is warned about the session they're running", async () => {
  await go(rin, `/campaigns/${cid}/sessions/${s1}`);
  await expect(warning(rin)).toContainText("Into the jungle (Tomb of Annihilation)");
  await expect(warning(rin)).toContainText("which you're running as the DM.");
});

test("the RSVP buttons in Discord warn too", async ({ request }) => {
  const reply = (await interact(request, buttonClick(RIN_DISCORD, `rsvp:${s1}:YES`))).json as { data: { content: string } };
  expect(reply.data.content).toContain("You're down as **I'm in** for **Session 1: Into the Dungeon**");
  expect(reply.data.content).toMatch(
    /\*\*Heads-up: this overlaps another session:\*\*\n- \*\*Into the jungle\*\* \(Tomb of Annihilation\), <t:\d+:F>, which you're running as the DM$/,
  );

  // Maybe warns as well; saying you can't make it doesn't.
  const maybe = (await interact(request, buttonClick(RIN_DISCORD, `rsvp:${s1}:MAYBE`))).json as { data: { content: string } };
  expect(maybe.data.content).toContain("Heads-up");
  const no = (await interact(request, buttonClick(RIN_DISCORD, `rsvp:${s1}:NO`))).json as { data: { content: string } };
  expect(no.data.content).toContain("You're down as **Can't make it**");
  expect(no.data.content).not.toContain("Heads-up");
  sql(`DELETE FROM "Rsvp" WHERE "sessionProposalId" = '${s1}' AND "memberId" IN (SELECT id FROM "CampaignMember" WHERE "userId" = '${userId(PLAYER2)}')`);
});

test("once you can't make one of them, the warnings go away", async () => {
  await go(percy, "/campaigns/tomb/sessions/clash");
  await percy.getByRole("button", { name: "Can't make it" }).click();
  await percy.getByLabel("Reason").fill("Double-booked, sorry");
  await percy.getByRole("button", { name: "Confirm" }).click();
  await expect(percy.getByText("Marked as not attending.")).toBeVisible();
  await expect(warning(percy)).toHaveCount(0);

  await go(percy, `/campaigns/${cid}/sessions/${s1}`);
  await expect(percy.getByRole("button", { name: "Yes, I'm in" })).toBeVisible();
  await expect(warning(percy)).toHaveCount(0);

  // A cancelled session doesn't count either.
  sql(`UPDATE "SessionProposal" SET status = 'CANCELLED' WHERE id = 'clash'`);
  await go(rin, `/campaigns/${cid}/sessions/${s1}`);
  await expect(rin.getByRole("button", { name: "Yes, I'm in" })).toBeVisible();
  await expect(warning(rin)).toHaveCount(0);
});

test.describe("the DM's propose and edit dialog", () => {
  let dana: Page;
  /** A session's start as the datetime-local value the dialog uses, plus some hours. */
  const localStart = (id: string, plusHours = 0) =>
    sql(`SELECT to_char(("startsAt" + interval '${plusHours} hours') AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Oslo', 'YYYY-MM-DD"T"HH24:MI') FROM "SessionProposal" WHERE id = '${id}'`);
  const booked = () => dana.getByRole("status").filter({ hasText: "You're already booked then" });

  test.beforeAll(async ({ browser }) => {
    // Dana, the DM here, also plays in Rin's campaign and said Yes to its session the next day.
    sql(`INSERT INTO "CampaignMember" (id, "campaignId", "userId", role, "joinedAt") VALUES ('tomb_dana', 'tomb', '${userId(DM)}', 'PLAYER', now())`);
    sql(`INSERT INTO "Rsvp" (id, "sessionProposalId", "memberId", status, "respondedAt", "updatedAt") VALUES ('dana_yes', 'nextday', 'tomb_dana', 'YES', now(), now())`);
    dana = await login(browser, DM);
  });

  test.afterAll(async () => {
    await dana?.context().close();
  });

  test("warns about a time they're already booked for, and saves anyway", async () => {
    await go(dana, `/campaigns/${cid}/sessions`);
    await dana.getByRole("button", { name: "Propose a session" }).click();

    // An hour into the other campaign's session.
    await dana.fill("#startsAt", localStart("nextday", 1));
    await expect(booked()).toContainText("The next day (Tomb of Annihilation)");
    await expect(booked()).toContainText("which you said you're in for.");

    // On top of a session in this campaign, which they run.
    await dana.fill("#startsAt", localStart(s1, 2));
    await expect(booked()).toContainText("Session 1: Into the Dungeon (Curse of the Crimson Throne)");
    await expect(booked()).toContainText("which you're running as the DM.");
    await expect(booked()).not.toContainText("The next day");

    // A free evening.
    await dana.fill("#startsAt", localStart(s1, 24 * 3));
    await expect(booked()).toHaveCount(0);

    await dana.fill("#startsAt", localStart("nextday", 1));
    await dana.fill("#title", "Double-booked on purpose");
    await dana.getByRole("button", { name: "Save" }).click();
    await expect(dana.getByText("Session saved. It overlaps The next day (Tomb of Annihilation), though.")).toBeVisible();
    expect(sql(`SELECT count(*) FROM "SessionProposal" WHERE title = 'Double-booked on purpose'`)).toBe("1");
  });

  test("editing a session doesn't warn about the session itself", async () => {
    await go(dana, `/campaigns/${cid}/sessions/${s1}`);
    await dana.getByRole("button", { name: "Edit" }).click();
    await expect(dana.locator("#startsAt")).toHaveValue(localStart(s1));
    await expect(booked()).toHaveCount(0);
  });
});

test.describe("poll dates", () => {
  const P1_DISCORD = "400000000000000002";
  let dana: Page, pollId: string;
  const local = (id: string, plusHours = 0) =>
    sql(`SELECT to_char(("startsAt" + interval '${plusHours} hours') AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Oslo', 'YYYY-MM-DD"T"HH24:MI') FROM "SessionProposal" WHERE id = '${id}'`);
  const booked = (page: Page) => page.getByRole("status").filter({ hasText: "You're already booked then" });

  test.beforeAll(async ({ browser }) => {
    dana = await login(browser, DM);
    sql(`INSERT INTO "Account" (id, "userId", type, provider, "providerAccountId") VALUES ('acct_percy', '${userId(PLAYER1)}', 'oauth', 'discord', '${P1_DISCORD}')`);
  });

  test.afterAll(async () => {
    await dana?.context().close();
  });

  test("the DM sees which dates clash while making a poll, and on the poll", async () => {
    await go(dana, `/campaigns/${cid}/sessions`);
    await dana.getByRole("button", { name: "Find a date" }).click();
    await dana.getByLabel("Date option 1", { exact: true }).fill(local(s1, 1)); // an hour into Session 1, which she runs
    await dana.getByLabel("Date option 2", { exact: true }).fill(local(s1, 24 * 3));
    await dana.getByLabel("Date option 3", { exact: true }).fill(local(s1, 24 * 4));
    await expect(booked(dana)).toHaveCount(1);
    await expect(booked(dana)).toContainText("Session 1: Into the Dungeon (Curse of the Crimson Throne)");
    await expect(booked(dana)).toContainText("which you're running as the DM.");

    await dana.getByRole("button", { name: "Send poll" }).click();
    await dana.waitForURL(/\/polls\//);
    pollId = dana.url().split("/polls/")[1];
    await expect(booked(dana)).toHaveCount(1);
    await expect(booked(dana)).toContainText("Session 1: Into the Dungeon");
  });

  test("players see their own clashes on the poll, and when suggesting a date", async () => {
    await go(percy, `/campaigns/${cid}/polls/${pollId}`);
    await expect(booked(percy)).toHaveCount(1); // he said Yes to Session 1
    await expect(booked(percy)).toContainText("which you said you're in for.");

    await percy.locator("#poll-new-date").fill(local(s1, -1));
    await expect(booked(percy)).toHaveCount(2);
    await percy.locator("#poll-new-date").fill(local(s1, 24 * 5));
    await expect(booked(percy)).toHaveCount(1);
  });

  test("the Discord voting panel marks the clashing date", async ({ request }) => {
    const panel = (await interact(request, buttonClick(P1_DISCORD, `pollvote:${pollId}`))).json as { data: { content: string } };
    const lines = panel.data.content.split("\n").filter((l) => l.startsWith("<t:"));
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/: \*\*not answered\*\* · already booked: Session 1: Into the Dungeon \(Curse of the Crimson Throne\)$/);
    expect(lines[1]).not.toContain("already booked");
    expect(lines[2]).not.toContain("already booked");
  });
});
