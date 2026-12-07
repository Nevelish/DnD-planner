import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";

import { DATABASE_URL, resetDatabase, sql } from "./support";

/**
 * The nightly backup service in docker-compose.truenas.yml: its script is
 * taken from the compose file as written, run against the test database,
 * and the backup it makes is restored into a scratch database and compared.
 */
test.describe.configure({ mode: "serial" });

/** The backup script in a compose file, as the container's shell gets it. */
function backupScript(file: string) {
  const lines = fs.readFileSync(path.join(__dirname, "..", file), "utf8").split("\n");
  const start = lines.findIndex((l, i) => l.trim() === "- |" && lines.slice(0, i).some((p) => p === "  backup:"));
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line && !line.startsWith("        ")) break;
    body.push(line.slice(8));
  }
  return body.join("\n").replace(/\$\$/g, "$"); // compose writes $ as $$
}

const db = new URL(DATABASE_URL);
const RESTORE_DB = `${db.pathname.slice(1)}_restore`;
let dir: string;

/** pg_dump and pg_restore of the server's own major version, as the backup
 * container has (a newer pg_dump writes settings an older server rejects).
 * Debian and Ubuntu keep each version's tools in /usr/lib/postgresql/<n>/bin. */
let toolsPath = process.env.PATH ?? "";
const tool = (name: string) => {
  const dir = toolsPath.split(":")[0];
  return dir && fs.existsSync(path.join(dir, name)) ? path.join(dir, name) : name;
};

function runBackup(extra: Record<string, string> = {}) {
  return execFileSync("sh", ["-c", backupScript("docker-compose.truenas.yml")], {
    encoding: "utf8",
    stdio: "pipe",
    env: {
      ...process.env,
      PATH: toolsPath,
      PGHOST: db.hostname,
      PGPORT: db.port || "5432",
      PGUSER: decodeURIComponent(db.username),
      PGPASSWORD: decodeURIComponent(db.password),
      PGDATABASE: db.pathname.slice(1),
      BACKUP_DIR: dir,
      BACKUP_KEEP: "14",
      BACKUP_TIME: "04:00",
      BACKUP_ONCE: "1",
      ...extra,
    },
  });
}
const dumps = () => fs.readdirSync(dir).filter((f) => f.endsWith(".dump")).sort();
const restoreUrl = () => Object.assign(new URL(DATABASE_URL), { pathname: `/${RESTORE_DB}` }).toString();
const countsIn = (url?: string) => {
  const query = `SELECT (SELECT count(*) FROM "User") || ',' || (SELECT count(*) FROM "Campaign") || ',' ||
    (SELECT count(*) FROM "SessionProposal") || ',' || (SELECT count(*) FROM "DmPage") || ',' || (SELECT count(*) FROM "Rsvp")`;
  return url
    ? execFileSync("psql", [url, "-X", "-q", "-t", "-A", "-c", query], { encoding: "utf8" }).trim()
    : sql(query);
};

test.beforeAll(() => {
  const major = Math.floor(Number(sql("SHOW server_version_num")) / 10000);
  const matching = `/usr/lib/postgresql/${major}/bin`;
  if (fs.existsSync(path.join(matching, "pg_dump"))) toolsPath = `${matching}:${toolsPath}`;
  resetDatabase();
  sql(`INSERT INTO "DmPage" (id, "campaignId", kind, title, content, "updatedAt")
       SELECT 'canary', id, 'DM', 'Backup canary', 'Ærendil and the Mötley crew', now() FROM "Campaign" LIMIT 1`);
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "dnd-backups-"));
});

test.afterAll(() => {
  sql(`DROP DATABASE IF EXISTS ${RESTORE_DB}`);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("both compose files have the same backup script", () => {
  expect(backupScript("docker-compose.yml")).toBe(backupScript("docker-compose.truenas.yml"));
  expect(backupScript("docker-compose.truenas.yml")).toContain("pg_dump --format=custom");
});

test("it makes a backup that restores to the same data", () => {
  const out = runBackup();
  expect(out).toMatch(/backup saved: dnd_planner-\d{4}-\d{2}-\d{2}_\d{6}\.dump \(/);
  expect(dumps()).toHaveLength(1);
  expect(fs.readdirSync(dir).some((f) => f.startsWith(".partial"))).toBe(false);
  // .status tells the app's Admin -> Backups page how it went.
  expect(fs.readFileSync(path.join(dir, ".status"), "utf8")).toMatch(new RegExp(`^ok \\d+ ${dumps()[0]}\n$`));

  sql(`DROP DATABASE IF EXISTS ${RESTORE_DB}`);
  sql(`CREATE DATABASE ${RESTORE_DB}`);
  execFileSync(tool("pg_restore"), ["--no-owner", "--exit-on-error", "-d", restoreUrl(), path.join(dir, dumps()[0])], { stdio: "pipe" });
  expect(countsIn(restoreUrl())).toBe(countsIn());
  expect(
    execFileSync("psql", [restoreUrl(), "-X", "-q", "-t", "-A", "-c", `SELECT content FROM "DmPage" WHERE id = 'canary'`], { encoding: "utf8" }).trim(),
  ).toBe("Ærendil and the Mötley crew");
});

test("it keeps only the newest ones, and leaves other files alone", () => {
  for (let i = 1; i <= 16; i++) {
    const file = path.join(dir, `dnd_planner-2026-01-${String(i).padStart(2, "0")}_0400.dump`);
    fs.writeFileSync(file, "old");
    const when = new Date(Date.now() - (20 + i) * 86_400_000);
    fs.utimesSync(file, when, when);
  }
  fs.writeFileSync(path.join(dir, "notes.txt"), "mine");
  runBackup();
  const kept = dumps();
  expect(kept).toHaveLength(14);
  // Every real backup is kept, and the newest of the old ones fill the rest.
  const real = kept.filter((f) => !f.startsWith("dnd_planner-2026-01-"));
  expect(real.length).toBeGreaterThanOrEqual(1);
  expect(kept.filter((f) => f.startsWith("dnd_planner-2026-01-"))).toEqual(
    Array.from({ length: 14 - real.length }, (_, i) => `dnd_planner-2026-01-${String(i + 1).padStart(2, "0")}_0400.dump`),
  );
  expect(fs.existsSync(path.join(dir, "notes.txt"))).toBe(true);
});

test("a failed backup says so and leaves nothing half-written", () => {
  const before = dumps();
  const out = execFileSync("sh", ["-c", `${backupScript("docker-compose.truenas.yml")}`], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: toolsPath,
      PGHOST: db.hostname,
      PGPORT: db.port || "5432",
      PGUSER: decodeURIComponent(db.username),
      PGPASSWORD: decodeURIComponent(db.password),
      PGDATABASE: "no_such_database_e2e", // pg_dump can't connect to it
      BACKUP_DIR: dir,
      BACKUP_KEEP: "14",
      BACKUP_ONCE: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  expect(out).not.toContain("backup saved");
  expect(fs.readFileSync(path.join(dir, ".status"), "utf8")).toMatch(/^failed \d+\n$/);
  expect(dumps()).toEqual(before);
  expect(fs.readdirSync(dir).some((f) => f.startsWith(".partial"))).toBe(false);
});
