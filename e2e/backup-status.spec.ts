import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

import { E2E_BACKUP_DIR as dir } from "./backupDir";
import { DM, PLAYER1, go, login, resetDatabase, sql } from "./support";

/** Admin -> Backups, and the notifications admins get when the nightly
 * backups fail or stop. The app reads the folder the backup service writes
 * to (BACKUP_DIR); here the test plays the backup service. */
test.describe.configure({ mode: "serial" });

let dm: Page, percy: Page;
const HOUR = 3_600_000;
const unix = (ms: number) => Math.floor(ms / 1000);

function dump(name: string, hoursAgo: number, bytes = 2048) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, Buffer.alloc(bytes));
  const when = new Date(Date.now() - hoursAgo * HOUR);
  fs.utimesSync(file, when, when);
}
const status = (text: string) => fs.writeFileSync(path.join(dir, ".status"), `${text}\n`);
const alerts = () =>
  sql(`SELECT coalesce(string_agg(u.email || ': ' || n.title, ' | ' ORDER BY n."createdAt"), '')
       FROM "Notification" n JOIN "User" u ON u.id = n."recipientId" WHERE n.type = 'BACKUP_ALERT'`);

test.beforeAll(async ({ browser }) => {
  fs.rmSync(dir, { recursive: true, force: true });
  resetDatabase();
  sql(`UPDATE "User" SET role = 'ADMIN' WHERE email = '${DM}'`);
  [dm, percy] = await Promise.all([login(browser, DM), login(browser, PLAYER1)]);
});

test.afterAll(async () => {
  fs.rmSync(dir, { recursive: true, force: true });
  await Promise.all([dm, percy].map((p) => p?.context().close()));
});

test("without the folder mounted, it says how to set it up", async () => {
  await go(dm, "/admin/backups");
  await expect(dm.getByText("The app can't see the backups folder")).toBeVisible();
  await expect(dm.getByText(`/mnt/…/backups:${dir}:ro`)).toBeVisible();

  // Only admins. (A refused page can still arrive as 200, as it streams.)
  await go(percy, "/admin/backups");
  await expect(percy.getByRole("heading", { name: "Nothing here" })).toBeVisible();
  await expect(percy.getByText("backups folder")).toHaveCount(0);
});

test("working backups: the newest first, and no alerts", async () => {
  fs.mkdirSync(dir, { recursive: true });
  dump("dnd_planner-2026-12-05_040000.dump", 50);
  dump("dnd_planner-2026-12-06_040000.dump", 26, 3 * 1024 * 1024);
  dump("dnd_planner-2026-12-07_040000.dump", 2, 300 * 1024);
  fs.writeFileSync(path.join(dir, "notes.txt"), "not a backup");
  status(`ok ${unix(Date.now() - 2 * HOUR)} dnd_planner-2026-12-07_040000.dump`);

  await go(dm, "/admin/backups");
  await expect(dm.getByTestId("backup-health")).toHaveText("Backups are working. The last one was 2 hours ago (300 KB).");
  await expect(dm.getByText("3 backups kept, 3.3 MB in all")).toBeVisible();
  const rows = dm.getByRole("list", { name: "Saved backups" }).getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("dnd_planner-2026-12-07_040000.dump");
  await expect(rows.nth(2)).toContainText("dnd_planner-2026-12-05_040000.dump");

  // The app checks every two seconds in the tests; give it a few goes.
  await dm.waitForTimeout(5000);
  expect(alerts()).toBe("");
});

test("a failed backup: admins are told, once, and the page says so", async () => {
  status(`failed ${unix(Date.now())}`);
  await expect.poll(alerts, { timeout: 15_000 }).toBe(`${DM}: The nightly backup failed`);

  await go(dm, "/admin/backups");
  await expect(dm.getByTestId("backup-health")).toContainText("The last backup failed (just now).");

  await go(dm, "/notifications");
  await expect(dm.getByText("The nightly backup failed")).toBeVisible();

  await dm.waitForTimeout(5000);
  expect(alerts()).toBe(`${DM}: The nightly backup failed`); // not again every check
});

test("when the next one works, they're told that too", async () => {
  dump("dnd_planner-2026-12-08_040000.dump", 0, 310 * 1024);
  status(`ok ${unix(Date.now())} dnd_planner-2026-12-08_040000.dump`);
  await expect.poll(alerts, { timeout: 15_000 }).toBe(
    `${DM}: The nightly backup failed | ${DM}: Backups are working again`,
  );
  expect(sql(`SELECT body FROM "Notification" WHERE title = 'Backups are working again'`)).toBe(
    "dnd_planner-2026-12-08_040000.dump was saved (310 KB).",
  );
});

test("no new backup for a day and a half: they're told backups have stopped", async () => {
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith(".dump"))) {
    const file = path.join(dir, name);
    const when = new Date(fs.statSync(file).mtimeMs - 40 * HOUR);
    fs.utimesSync(file, when, when);
  }
  await expect.poll(alerts, { timeout: 15_000 }).toContain("Backups have stopped");
  expect(sql(`SELECT body FROM "Notification" WHERE title = 'Backups have stopped'`)).toBe(
    "No new backup since 40 hours ago. Check that the backup container is running.",
  );

  await go(dm, "/admin/backups");
  await expect(dm.getByTestId("backup-health")).toContainText("No new backup since 40 hours ago.");
});

test("a folder the app isn't allowed to read says so", async () => {
  test.skip(process.getuid?.() === 0, "root can read anything");
  fs.chmodSync(dir, 0o000);
  try {
    await go(dm, "/admin/backups");
    await expect(dm.getByText("but the app isn't allowed to read it")).toBeVisible();
  } finally {
    fs.chmodSync(dir, 0o755);
  }
});
