import "server-only";
import fs from "node:fs/promises";
import path from "node:path";

import { prisma } from "@/lib/prisma";
import { pushToRecipients } from "@/lib/push";

/**
 * What the app can see of the nightly backups (the `backup` service in the
 * compose files). Its folder is mounted into the app read-only, at
 * BACKUP_DIR (default /backups); the app only ever reads it.
 *
 * The backup script writes `.status` after every run: "ok <unix time>
 * <file>" or "failed <unix time>", so a failed night shows up here even
 * though the failed dump itself is thrown away.
 */

/** No new backup for this long means they've stopped (one a day is normal). */
export const STALE_AFTER_HOURS = 36;

export type BackupFile = { name: string; size: number; at: Date };
export type BackupProblem =
  | { kind: "failed"; at: Date }
  | { kind: "stale"; newest: BackupFile }
  | { kind: "none" };
export type BackupStatus =
  | { visible: false; dir: string; reason: "missing" | "no-access" }
  | { visible: true; dir: string; backups: BackupFile[]; totalSize: number; problem: BackupProblem | null };

export const backupDir = () => process.env.BACKUP_DIR || "/backups";

export async function backupStatus(now = new Date()): Promise<BackupStatus> {
  const dir = backupDir();
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return { visible: false, dir, reason: code === "EACCES" || code === "EPERM" ? "no-access" : "missing" };
  }

  const backups = (
    await Promise.all(
      names
        .filter((n) => /^dnd_planner-.*\.dump$/.test(n))
        .map(async (name) => {
          const stat = await fs.stat(path.join(dir, name)).catch(() => null);
          return stat?.isFile() ? { name, size: stat.size, at: stat.mtime } : null;
        }),
    )
  )
    .filter((b): b is BackupFile => b !== null)
    .sort((a, b) => b.at.getTime() - a.at.getTime());

  const status = await fs.readFile(path.join(dir, ".status"), "utf8").catch(() => "");
  const failed = /^failed (\d+)/.exec(status.trim());

  let problem: BackupProblem | null = null;
  if (failed) problem = { kind: "failed", at: new Date(Number(failed[1]) * 1000) };
  else if (backups.length === 0) problem = { kind: "none" };
  else if (now.getTime() - backups[0].at.getTime() > STALE_AFTER_HOURS * 3_600_000) {
    problem = { kind: "stale", newest: backups[0] };
  }

  return { visible: true, dir, backups, totalSize: backups.reduce((sum, b) => sum + b.size, 0), problem };
}

/** One key per problem, so each failed night (or each time they stop) is
 * told once. "none" isn't alerted: right after setting up, the first backup
 * may simply not have run yet, and the page says so. */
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
  const days = Math.round(hours / 24);
  return `${days} days ago`;
}

/**
 * Tells the admins when backups go wrong, and when they're working again.
 * Runs with the reminder checks every few minutes. Nothing happens unless
 * the backups folder is mounted into the app.
 */
export async function checkBackups() {
  const status = await backupStatus();
  if (!status.visible) return;

  const key = alertKey(status.problem);
  const settings = await prisma.appSettings.findUnique({ where: { id: "default" }, select: { backupAlert: true } });
  const previous = settings?.backupAlert ?? null;
  if (key === previous) return;

  await prisma.appSettings.upsert({
    where: { id: "default" },
    create: { id: "default", backupAlert: key },
    update: { backupAlert: key },
  });

  const problem = status.problem;
  let message: { title: string; body: string };
  if (problem?.kind === "failed") {
    message = {
      title: "The nightly backup failed",
      body: "The last backup of the planner's database didn't finish. The backup container's log says why. Older backups are still there.",
    };
  } else if (problem?.kind === "stale") {
    message = {
      title: "Backups have stopped",
      body: `No new backup since ${ago(problem.newest.at)}. Check that the backup container is running.`,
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
  await pushToRecipients(
    admins.map((a) => a.id),
    "BACKUP_ALERT",
    { ...message, url: link, tag: "BACKUP_ALERT" },
  );
}
