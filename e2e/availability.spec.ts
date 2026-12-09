import { expect, test, type Page } from "@playwright/test";

import { DM, PLAYER1, PLAYER2, campaignId, go, login, resetDatabase, sql, userId } from "./support";

/** Usual weekly availability (Calendar page), and the DM's "Suggest dates"
 * when making a date poll. */
test.describe.configure({ mode: "serial" });

let cid: string, dm: Page, percy: Page;
/** The four Saturdays in the four weeks from tomorrow, Oslo time. */
let saturdays: string[];

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  // Keep the seeded session out of the four weeks that get suggested.
  sql(`UPDATE "SessionProposal" SET "startsAt" = (((now() AT TIME ZONE 'Europe/Oslo')::date + 60 + time '19:00') AT TIME ZONE 'Europe/Oslo') AT TIME ZONE 'UTC'`);
  saturdays = sql(`SELECT to_char(d, 'YYYY-MM-DD') FROM generate_series(
      (now() AT TIME ZONE 'Europe/Oslo')::date + 1, (now() AT TIME ZONE 'Europe/Oslo')::date + 28, interval '1 day') d
    WHERE extract(isodow FROM d) = 6 ORDER BY d`).split("\n");
  [dm, percy] = await Promise.all([login(browser, DM), login(browser, PLAYER1)]);
});

test.afterAll(async () => {
  await Promise.all([dm, percy].map((p) => p?.context().close()));
});

test("a player sets when they can usually play", async () => {
  await go(percy, "/calendar");
  await percy.getByRole("checkbox", { name: "Friday" }).check();
  await percy.getByLabel("Friday until").fill("23:59");
  await percy.getByRole("checkbox", { name: "Saturday" }).check();
  await percy.getByLabel("Saturday from").fill("12:00");
  await percy.getByLabel("Saturday until").fill("23:59");
  await percy.getByRole("button", { name: "Save" }).click();
  await expect(percy.getByText("Saved. Your DMs and GMs will see it when they look for a date.")).toBeVisible();
  expect(sql(`SELECT string_agg(weekday || ' ' || "startTime" || '-' || "endTime", ',' ORDER BY weekday) FROM "WeeklyAvailability"`))
    .toBe("5 18:00-23:59,6 12:00-23:59");

  await percy.reload({ waitUntil: "networkidle" });
  await expect(percy.getByRole("checkbox", { name: "Saturday" })).toBeChecked();
  await expect(percy.getByRole("checkbox", { name: "Monday" })).not.toBeChecked();
  await expect(percy.getByLabel("Saturday from")).toHaveValue("12:00");

  // The end has to come after the start.
  await percy.getByRole("checkbox", { name: "Monday" }).check();
  await percy.getByLabel("Monday from").fill("20:00");
  await percy.getByLabel("Monday until").fill("19:00");
  await percy.getByRole("button", { name: "Save" }).click();
  await expect(percy.getByText("Each day's end has to be after its start.")).toBeVisible();
  expect(sql(`SELECT count(*) FROM "WeeklyAvailability"`)).toBe("2");
});

test("the DM gets the evenings that suit the most players, and adds one to the poll", async () => {
  // Rin is usually free on Saturdays, but away on the first one.
  sql(`INSERT INTO "WeeklyAvailability" (id, "userId", weekday, "startTime", "endTime") VALUES ('rin_sat', '${userId(PLAYER2)}', 6, '17:00', '23:59')`);
  sql(`INSERT INTO "AwayPeriod" (id, "userId", "startsOn", "endsOn") VALUES ('rin_away', '${userId(PLAYER2)}', '${saturdays[0]}', '${saturdays[0]}')`);
  // The DM already runs a session on the second Saturday.
  sql(`INSERT INTO "SessionProposal" (id, "campaignId", "proposedById", title, "startsAt", "durationMinutes", status, "updatedAt")
       VALUES ('dm_busy', '${cid}', '${userId(DM)}', 'Already planned', ((date '${saturdays[1]}' + time '19:00') AT TIME ZONE 'Europe/Oslo') AT TIME ZONE 'UTC', 180, 'PROPOSED', now())`);

  await go(dm, `/campaigns/${cid}/sessions`);
  await dm.getByRole("button", { name: "Find a date" }).click();
  await expect(dm.getByLabel(/Not sure which dates to offer\? Starting at/)).toHaveValue("19:00"); // the usual start time
  await dm.getByRole("button", { name: "Suggest dates" }).click();

  const rows = dm.getByRole("list", { name: "Suggested dates" }).getByRole("listitem");
  await expect(rows.first()).toBeVisible();
  await expect(dm.getByText("2 of 2 players have said when they can usually play")).toBeVisible();
  const texts = await rows.allInnerTexts();
  // The last two Saturdays suit both players; the first (Rin away) and second (the DM is busy) don't.
  expect(texts.slice(0, 2).every((t) => t.includes("Sat") && t.includes("2 of 2 free"))).toBe(true);
  expect(texts.slice(2).every((t) => t.includes("1 of 2 free"))).toBe(true);
  expect(texts.some((t) => t.includes("Rin Rogue: away"))).toBe(true);
  expect(texts.some((t) => t.includes("Rin Rogue: not usually free"))).toBe(true); // a Friday

  await rows.first().getByRole("button", { name: /^Add / }).click();
  await expect(rows.first().getByRole("button", { name: /^Add / })).toHaveText("Added");
  await expect(dm.getByLabel("Date option 1", { exact: true })).toHaveValue(`${saturdays[2]}T19:00`);
});

test("players who haven't said count as no info, not as busy", async () => {
  sql(`DELETE FROM "WeeklyAvailability" WHERE "userId" = '${userId(PLAYER1)}'`);
  await go(dm, `/campaigns/${cid}/sessions`);
  await dm.getByRole("button", { name: "Find a date" }).click();
  await dm.getByRole("button", { name: "Suggest dates" }).click();
  const rows = dm.getByRole("list", { name: "Suggested dates" }).getByRole("listitem");
  await expect(rows.first()).toContainText("1 of 2 free");
  await expect(rows.first()).toContainText("Percy Player: no info");
  await expect(dm.getByText("1 of 2 players have said when they can usually play")).toBeVisible();
});
