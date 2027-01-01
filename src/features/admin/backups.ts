import "server-only";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { prisma } from "@/lib/prisma";
import { queuePush } from "@/features/notifications/push";

/**
 * Nightly backups of the whole database, made by the app itself with
 * pg_dump (the Docker image has PostgreSQL 16's client tools, matching the
 * postgres:16 database). They go in BACKUP_DIR (default /backups), which the
 * compose files mount from the host; without it, nothing is backed up and
 * Admin -> Backups says how to set it up.
 */

/** No new backup for this long means they've stopped (one a day is normal). */
export const STALE_AFTER_HOURS = 36;
export const BACKUP_NAME = /^dnd_planner-\d{4}-\d{2}-\d{2}_\d{6}\.dump$/;
const PG_DUMP_TIMEOUT_MS = 15 * 60_000;

export type BackupFile = { name: string; size: number; at: Date };
/** missing: not mounted. no-access/read-only: mounted, but the app can't list or write it. */
export type FolderState = "ok" | "missing" | "no-access" | "read-only";
export type BackupProblem =
  | { kind: "failed"; at: Date; message: string }
  | { kind: "stale"; newest: BackupFile }
  | { kind: "none" };
export type BackupStatus = {
  dir: string;
  folder: FolderState;
  backups: BackupFile[];
  totalSize: number;
  time: string;
  keep: number;
  lastRunAt: Date | null;
  problem: BackupProblem | null;
};

export const backupDir = () => process.env.BACKUP_DIR || "/backups";
/** A file in the backups folder. The folder comes from the environment, so
 * the build mustn't try to trace it (that would pull in the whole project). */
export const inBackupDir = (name: string, dir = backupDir()) => path.join(/*turbopackIgnore: true*/ dir, name);
/** pg_dump, from PG_BIN_DIR if set (to pick one of several installed versions). */
const pgDump = () => (process.env.PG_BIN_DIR ? path.join(/*turbopackIgnore: true*/ process.env.PG_BIN_DIR, "pg_dump") : "pg_dump");

async function folderState(dir: string): Promise<FolderState> {
  try {
    await fs.stat(dir);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return code === "EACCES" || code === "EPERM" ? "no-access" : "missing";
  }
  try {
    await fs.access(dir, fs.constants.R_OK | fs.constants.X_OK);
  } catch {
    return "no-access";
  }
  try {
    await fs.access(dir, fs.constants.W_OK);
  } catch {
    return "read-only";
  }
  return "ok";
}

/** The backups in the folder, newest first. Other files are left alone. */
async function listBackups(dir: string): Promise<BackupFile[]> {
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  const files = await Promise.all(
    names
      .filter((n) => BACKUP_NAME.test(n))
      .map(async (name) => {
        const stat = await fs.stat(inBackupDir(name, dir)).catch(() => null);
        return stat?.isFile() ? { name, size: stat.size, at: stat.mtime } : null;
      }),
  );
  return files.filter((b): b is BackupFile => b !== null).sort((a, b) => b.at.getTime() - a.at.getTime());
}

async function settings() {
  const s = await prisma.appSettings.findUnique({
    where: { id: "default" },
    select: { backupTime: true, backupKeep: true, backupLastRunAt: true, backupLastError: true, backupAlert: true },
  });
  return {
    time: s?.backupTime ?? "04:00",
    keep: s?.backupKeep ?? 14,
    lastRunAt: s?.backupLastRunAt ?? null,
    lastError: s?.backupLastError ?? null,
    alert: s?.backupAlert ?? null,
  };
}

export async function backupStatus(now = new Date()): Promise<BackupStatus> {
  const dir = backupDir();
  const [folder, backups, s] = await Promise.all([folderState(dir), listBackups(dir), settings()]);

  let problem: BackupProblem | null = null;
  if (s.lastError && s.lastRunAt) problem = { kind: "failed", at: s.lastRunAt, message: s.lastError };
  else if (backups.length === 0) problem = { kind: "none" };
  else if (now.getTime() - backups[0].at.getTime() > STALE_AFTER_HOURS * 3_600_000) {
    problem = { kind: "stale", newest: backups[0] };
  }

  return {
    dir,
    folder,
    backups,
    totalSize: backups.reduce((sum, b) => sum + b.size, 0),
    time: s.time,
    keep: s.keep,
    lastRunAt: s.lastRunAt,
    problem,
  };
}

// ---------- Making one ----------

/** DATABASE_URL as pg_dump takes it: the password goes in PGPASSWORD (so
 * it's not on the command line), and Prisma-only options are dropped. */
function connection() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  const password = decodeURIComponent(url.password);
  url.password = "";
  const keep = ["sslmode", "sslrootcert", "sslcert", "sslkey", "connect_timeout", "options", "application_name"];
  for (const key of [...url.searchParams.keys()]) if (!keep.includes(key)) url.searchParams.delete(key);
  return { url: url.toString(), password };
}

const pad = (n: number) => String(n).padStart(2, "0");
/** dnd_planner-2026-12-08_040000.dump, in the server's time zone. */
function backupName(d: Date) {
  return `dnd_planner-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.dump`;
}

/** pg_dump's own words, without the noise: its last few lines, briefly. */
function reasonOf(e: unknown) {
  const err = e as { stderr?: string; code?: string; message?: string; killed?: boolean };
  if (err.code === "ENOENT") return "pg_dump isn't installed in this container.";
  if (err.killed) return "pg_dump took too long and was stopped.";
  if (err.code === "EACCES" || err.code === "EROFS") return `The app can't write to ${backupDir()}.`;
  const text = (err.stderr || err.message || String(e)).trim();
  return text.split("\n").slice(-3).join("\n").slice(-500) || "Unknown error.";
}

let running: Promise<BackupResult> | null = null;
export type BackupResult = { ok: true; file: BackupFile } | { ok: false; error: string };

/** Makes a backup now, then removes the oldest ones beyond "keep". Only
 * one runs at a time: a second call while one is running gets its result. */
export function runBackup(): Promise<BackupResult> {
  running ??= makeBackup().finally(() => {
    running = null;
  });
  return running;
}

async function makeBackup(): Promise<BackupResult> {
  const dir = backupDir();
  const started = new Date();
  let name = backupName(started);
  // Two in the same second (a click right after the nightly one) would share
  // a name; wait for the next second rather than overwrite the first.
  while (await fs.stat(inBackupDir(name, dir)).then(() => true, () => false)) {
    await new Promise((r) => setTimeout(r, 1000));
    name = backupName(new Date());
  }
  const partial = inBackupDir(`.partial-${name}`, dir);
  let result: BackupResult;

  try {
    const folder = await folderState(dir);
    if (folder === "missing") throw Object.assign(new Error(`There's no backups folder at ${dir}.`), { stderr: "" });
    if (folder !== "ok") throw Object.assign(new Error(`The app can't write to ${dir}.`), { stderr: "" });

    const { url, password } = connection();
    await promisify(execFile)(pgDump(), [
      "--format=custom",
      // The job queue's own tables: work in progress, not data to restore
      // (an old backup would otherwise bring back reminders long since sent).
      "--exclude-schema=pgboss",
      `--file=${partial}`,
      `--dbname=${url}`,
    ], {
      env: { ...process.env, PGPASSWORD: password },
      timeout: PG_DUMP_TIMEOUT_MS,
      maxBuffer: 1024 * 1024,
    });
    await fs.rename(partial, inBackupDir(name, dir));
    const stat = await fs.stat(inBackupDir(name, dir));
    result = { ok: true, file: { name, size: stat.size, at: stat.mtime } };

    const { keep } = await settings();
    const old = (await listBackups(dir)).slice(keep);
    await Promise.all(old.map((b) => fs.rm(inBackupDir(b.name, dir), { force: true })));
  } catch (e) {
    await fs.rm(partial, { force: true }).catch(() => {});
    result = { ok: false, error: reasonOf(e) };
    console.error(`[backups] backup failed: ${result.error}`);
  }

  await prisma.appSettings.upsert({
    where: { id: "default" },
    create: { id: "default", backupLastRunAt: started, backupLastError: result.ok ? null : result.error },
    update: { backupLastRunAt: started, backupLastError: result.ok ? null : result.error },
  });
  return result;
}

/** The latest scheduled backup time at or before `now` ("04:00" today, or
 * yesterday's if it's not 04:00 yet), in the server's time zone. */
export function lastScheduled(time: string, now = new Date()) {
  const [h, m] = time.split(":").map(Number);
  const at = new Date(now);
  at.setHours(h, m, 0, 0);
  if (at > now) at.setDate(at.getDate() - 1);
  return at;
}

// ---------- Telling the admins ----------

/** One key per problem, so each failed night (or each time they stop) is
 * told once. "none" isn't alerted: the first backup is made straight away,
 * and if it fails, that's "failed". */
function alertKey(problem: BackupProblem | null) {
  if (problem?.kind === "failed") return `failed:${problem.at.getTime()}`;
  if (problem?.kind === "stale") return `stale:${problem.newest.name}`;
  return null;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

/** "3 hours ago", "2 days ago". */
export function ago(date: Date, now = new Date()) {
  const minutes = Math.max(0, Math.round((now.getTime() - date.getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  return `${Math.round(hours / 24)} days ago`;
}

/**
 * Runs every few minutes with the reminder checks: makes the nightly backup
 * when it's due (and the first one as soon as the folder is there), then
 * tells the admins if backups failed or stopped, and when they work again.
 * Does nothing until the backups folder is mounted.
 */
export async function checkBackups(now = new Date()) {
  const dir = backupDir();
  if ((await folderState(dir)) === "missing") return;

  const s = await settings();
  if (!s.lastRunAt || s.lastRunAt < lastScheduled(s.time, now)) await runBackup();

  const status = await backupStatus();
  const key = alertKey(status.problem);
  const previous = (await settings()).alert;
  if (key === previous) return;

  await prisma.appSettings.update({ where: { id: "default" }, data: { backupAlert: key } });

  const problem = status.problem;
  let message: { title: string; body: string };
  if (problem?.kind === "failed") {
    message = { title: "The nightly backup failed", body: `${problem.message.split("\n").at(-1)} Older backups are still there.` };
  } else if (problem?.kind === "stale") {
    message = {
      title: "Backups have stopped",
      body: `No new backup since ${ago(problem.newest.at)}. Admin → Backups has the details.`,
    };
  } else if (previous && status.backups.length > 0) {
    message = {
      title: "Backups are working again",
      body: `${status.backups[0].name} was saved (${formatBytes(status.backups[0].size)}).`,
    };
  } else {
    return;
  }

  // Every admin, always: this isn't something to be able to switch off.
  const admins = await prisma.user.findMany({ where: { role: "ADMIN", disabled: false }, select: { id: true } });
  if (admins.length === 0) return;
  const link = "/admin/backups";
  await prisma.notification.createMany({
    data: admins.map((a) => ({ recipientId: a.id, type: "BACKUP_ALERT" as const, link, ...message })),
  });
  await queuePush(
    admins.map((a) => a.id),
    "BACKUP_ALERT",
    { ...message, url: link, tag: "BACKUP_ALERT" },
  );
}
