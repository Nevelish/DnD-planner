import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

import { E2E_BACKUP_DIR as dir, E2E_PG_DUMP_FAIL } from "./backupDir";
import { DATABASE_URL, DM, PLAYER1, go, login, resetDatabase, sql } from "./support";

/** The nightly backups the app makes itself (Admin -> Backups): the first
 * one as soon as there's a folder, "Back up now", downloads, how many are
 * kept, the schedule, and the notifications admins get when they fail or
 * stop. The folder only exists while this spec runs. */
test.describe.configure({ mode: "serial" });

let dm: Page, percy: Page;
const HOUR = 3_600_000;
const dumps = () => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^dnd_planner-.*\.dump$/.test(f)).sort() : []);
const alerts = () =>
  sql(`SELECT coalesce(string_agg(u.email || ': ' || n.title, ' | ' ORDER BY n."createdAt"), '')
       FROM "Notification" n JOIN "User" u ON u.id = n."recipientId" WHERE n.type = 'BACKUP_ALERT'`);
const backDate = (file: string, hours: number) => {
  const when = new Date(fs.statSync(file).mtimeMs - hours * HOUR);
  fs.utimesSync(file, when, when);
};

// pg_restore/psql of the database server's own version, as in the Docker image.
const db = new URL(DATABASE_URL);
const RESTORE_DB = `${db.pathname.slice(1)}_restore`;
const restoreUrl = () => Object.assign(new URL(DATABASE_URL), { pathname: `/${RESTORE_DB}` }).toString();
let pgBin = "";
const tool = (name: string) => (pgBin ? path.join(pgBin, name) : name);
const counts = (url: string) =>
  execFileSync(tool("psql"), [url, "-X", "-q", "-t", "-A", "-c",
    `SELECT (SELECT count(*) FROM "User") || ',' || (SELECT count(*) FROM "Campaign") || ',' ||
            (SELECT count(*) FROM "SessionProposal") || ',' || (SELECT count(*) FROM "DmPage")`], { encoding: "utf8" }).trim();

test.beforeAll(async ({ browser }) => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(E2E_PG_DUMP_FAIL, { force: true });
  resetDatabase();
  const major = Math.floor(Number(sql("SHOW server_version_num")) / 10000);
  if (fs.existsSync(`/usr/lib/postgresql/${major}/bin/pg_restore`)) pgBin = `/usr/lib/postgresql/${major}/bin`;
  sql(`UPDATE "User" SET role = 'ADMIN' WHERE email = '${DM}'`);
  sql(`INSERT INTO "DmPage" (id, "campaignId", kind, title, content, "updatedAt")
       SELECT 'canary', id, 'DM', 'Backup canary', 'Ærendil and the Mötley crew', now() FROM "Campaign" LIMIT 1`);
  [dm, percy] = await Promise.all([login(browser, DM), login(browser, PLAYER1)]);
});

test.afterAll(async () => {
  if (fs.existsSync(dir)) fs.chmodSync(dir, 0o755);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(E2E_PG_DUMP_FAIL, { force: true });
  sql(`DROP DATABASE IF EXISTS ${RESTORE_DB}`);
  await Promise.all([dm, percy].map((p) => p?.context().close()));
});

test("without a backups folder, backups are off and the page says how to add one", async () => {
  await go(dm, "/admin/backups");
  await expect(dm.getByText("Backups are off: there's no backups folder for them.")).toBeVisible();
  await expect(dm.getByText(`/mnt/…/backups:${dir}`)).toBeVisible();

  // Only admins. (A refused page can still arrive as 200, as it streams.)
  await go(percy, "/admin/backups");
  await expect(percy.getByRole("heading", { name: "Nothing here" })).toBeVisible();
  await expect(percy.getByText("backups folder")).toHaveCount(0);
});

test("once there's a folder, the first backup is made straight away, and it restores", async () => {
  fs.mkdirSync(dir, { recursive: true });
  await expect.poll(dumps, { timeout: 20_000 }).toHaveLength(1);
  expect(fs.readdirSync(dir).some((f) => f.startsWith(".partial"))).toBe(false);

  await go(dm, "/admin/backups");
  await expect(dm.getByTestId("backup-health")).toContainText("Backups are working. The last one was just now");
  await expect(dm.getByRole("list", { name: "Saved backups" }).getByRole("listitem")).toHaveCount(1);

  sql(`DROP DATABASE IF EXISTS ${RESTORE_DB}`);
  sql(`CREATE DATABASE ${RESTORE_DB}`);
  execFileSync(tool("pg_restore"), ["--no-owner", "--exit-on-error", "-d", restoreUrl(), path.join(dir, dumps()[0])], { stdio: "pipe" });
  expect(counts(restoreUrl())).toBe(counts(DATABASE_URL));
  expect(
    execFileSync(tool("psql"), [restoreUrl(), "-X", "-q", "-t", "-A", "-c", `SELECT content FROM "DmPage" WHERE id = 'canary'`], { encoding: "utf8" }).trim(),
  ).toBe("Ærendil and the Mötley crew");
});

test("Back up now makes another one", async () => {
  await go(dm, "/admin/backups");
  await dm.getByRole("button", { name: "Back up now" }).click();
  await expect(dm.getByText(/^Backup saved: dnd_planner-.*\.dump \(.+\)$/)).toBeVisible();
  expect(dumps()).toHaveLength(2);
  await expect(dm.getByRole("list", { name: "Saved backups" }).getByRole("listitem")).toHaveCount(2);
});

test("admins can download a backup; nobody else, and nothing else", async () => {
  const name = dumps()[0];
  const response = await dm.request.get(`/api/admin/backups/${name}`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-disposition"]).toBe(`attachment; filename="${name}"`);
  expect((await response.body()).subarray(0, 5).toString()).toBe("PGDMP"); // pg_dump's custom format
  await expect(dm.getByRole("link", { name: `Download ${name}` })).toHaveAttribute("href", `/api/admin/backups/${name}`);

  expect((await percy.request.get(`/api/admin/backups/${name}`)).status()).toBe(404);
  fs.writeFileSync(path.join(dir, "notes.txt"), "mine");
  for (const other of ["notes.txt", "..%2F..%2Fetc%2Fpasswd", `${name}%00.txt`, "dnd_planner-2026-01-01_000000.dump"]) {
    expect([400, 404], other).toContain((await dm.request.get(`/api/admin/backups/${other}`)).status());
  }
});

test("it keeps only the newest ones, and leaves other files alone", async () => {
  for (let i = 1; i <= 4; i++) {
    const file = path.join(dir, `dnd_planner-2026-01-0${i}_040000.dump`);
    fs.writeFileSync(file, "old");
    backDate(file, 300 - i);
  }
  fs.writeFileSync(path.join(dir, "manual-before-update.dump"), "mine");

  await go(dm, "/admin/backups");
  await dm.getByLabel("Backups to keep").fill("3");
  await dm.getByLabel("Every night at").fill("03:30");
  await dm.getByRole("button", { name: "Save" }).click();
  await expect(dm.getByText("Backup settings saved.")).toBeVisible();
  expect(sql(`SELECT "backupTime" || ' ' || "backupKeep" FROM "AppSettings"`)).toBe("03:30 3");

  const real = dumps().filter((f) => !f.startsWith("dnd_planner-2026-01-"));
  await dm.getByRole("button", { name: "Back up now" }).click();
  await expect(dm.getByText(/^Backup saved:/)).toBeVisible();
  const kept = dumps();
  expect(kept).toHaveLength(3);
  expect(kept.filter((f) => f.startsWith("dnd_planner-2026-01-"))).toEqual([]);
  expect(real.every((f) => kept.includes(f))).toBe(true); // the two real ones, and the new one
  expect(fs.existsSync(path.join(dir, "notes.txt"))).toBe(true);
  expect(fs.existsSync(path.join(dir, "manual-before-update.dump"))).toBe(true);
});

test("a failed backup: the page says why, and admins are told once", async () => {
  fs.writeFileSync(E2E_PG_DUMP_FAIL, "");
  const before = dumps();
  await go(dm, "/admin/backups");
  await dm.getByRole("button", { name: "Back up now" }).click();
  await expect(dm.getByText("The backup failed: pg_dump: error: connection to server failed: the tests said no")).toBeVisible();
  expect(dumps()).toEqual(before);
  expect(fs.readdirSync(dir).some((f) => f.startsWith(".partial"))).toBe(false);

  await expect(dm.getByTestId("backup-health")).toContainText("The last backup failed (just now).");
  await expect(dm.getByTestId("backup-health")).toContainText("the tests said no");

  await expect.poll(alerts, { timeout: 15_000 }).toBe(`${DM}: The nightly backup failed`);
  expect(sql(`SELECT body FROM "Notification" WHERE type = 'BACKUP_ALERT'`)).toBe(
    "pg_dump: error: connection to server failed: the tests said no Older backups are still there.",
  );
  await dm.waitForTimeout(5000);
  expect(alerts()).toBe(`${DM}: The nightly backup failed`); // not again every check
});

test("when the next one works, they're told that too", async () => {
  fs.rmSync(E2E_PG_DUMP_FAIL, { force: true });
  await go(dm, "/admin/backups");
  await dm.getByRole("button", { name: "Back up now" }).click();
  await expect(dm.getByText(/^Backup saved:/)).toBeVisible();
  await expect.poll(alerts, { timeout: 15_000 }).toBe(
    `${DM}: The nightly backup failed | ${DM}: Backups are working again`,
  );
});

test("the nightly backup runs when its time has come, once", async () => {
  const before = dumps();
  // As if the last one ran two days ago: one is due.
  sql(`UPDATE "AppSettings" SET "backupLastRunAt" = now() - interval '2 days'`);
  await expect.poll(() => dumps().filter((f) => !before.includes(f)).length, { timeout: 15_000 }).toBe(1);
  await dm.waitForTimeout(5000);
  expect(dumps().filter((f) => !before.includes(f))).toHaveLength(1);
});

test("no new backup for a day and a half: they're told backups have stopped", async () => {
  for (const name of dumps()) backDate(path.join(dir, name), 40);
  await expect.poll(alerts, { timeout: 15_000 }).toContain("Backups have stopped");
  expect(sql(`SELECT body FROM "Notification" WHERE title = 'Backups have stopped'`)).toBe(
    "No new backup since 40 hours ago. Admin → Backups has the details.",
  );
  await go(dm, "/admin/backups");
  await expect(dm.getByTestId("backup-health")).toContainText("No new backup since 40 hours ago.");
});

test("a folder the app can't write to says so", async () => {
  test.skip(process.getuid?.() === 0, "root can write anywhere");
  fs.chmodSync(dir, 0o555);
  try {
    await go(dm, "/admin/backups");
    await expect(dm.getByText(`The app can read ${dir}, but not write to it.`)).toBeVisible();
    await expect(dm.getByRole("button", { name: "Back up now" })).toBeDisabled();
  } finally {
    fs.chmodSync(dir, 0o755);
  }
});
