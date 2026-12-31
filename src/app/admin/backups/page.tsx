import { CircleAlertIcon, CircleCheckIcon, CircleDashedIcon, DownloadIcon } from "lucide-react";

import { requireAdminForPage } from "@/lib/permissions";
import { STALE_AFTER_HOURS, ago, backupStatus, formatBytes } from "@/features/admin/backups";
import { formatSessionDateTimeForUser, getDateTimePrefs } from "@/lib/sessionDateFormat";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BackupNowButton, BackupSettingsForm } from "@/features/admin/components/backup-controls";

/** The nightly backups the app makes: how they're doing, when they run,
 * and every one kept, to download. */
export default async function AdminBackupsPage() {
  const { userId } = await requireAdminForPage();
  const [status, prefs] = await Promise.all([backupStatus(), getDateTimePrefs(userId)]);
  const when = (date: Date) => formatSessionDateTimeForUser(date, prefs);
  const { backups, problem, folder } = status;
  const newest = backups[0];
  const serverZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  if (folder === "missing") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Backups</CardTitle>
          <CardDescription>
            Backups are off: there&apos;s no backups folder for them. The app makes one every night once it has
            one.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 pb-6 text-sm">
          <p>
            Add a folder to the <code>app</code> service, at <code>{status.dir}</code>. On TrueNAS, use a dataset
            of its own:
          </p>
          <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs">
            {`  app:\n    volumes:\n      - /mnt/…/backups:${status.dir}`}
          </pre>
          <p className="text-muted-foreground">See &quot;Backups&quot; in the README.</p>
        </CardContent>
      </Card>
    );
  }

  const cantWrite = folder === "no-access" || folder === "read-only";

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Backups</CardTitle>
          <CardDescription>
            Every night the app saves a copy of the whole database (notebooks, recaps, pictures, settings) to{" "}
            <code>{status.dir}</code>. Admins get a notification if one fails, or if none has been made for{" "}
            {STALE_AFTER_HOURS} hours.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 pb-6 text-sm">
          {cantWrite && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3">
              <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
              <div>
                <p className="font-medium">
                  {folder === "read-only"
                    ? `The app can read ${status.dir}, but not write to it.`
                    : `The app isn't allowed to use ${status.dir}.`}
                </p>
                <p className="text-muted-foreground">
                  The app runs as user ID 1001. Give it write access to the backups folder (on TrueNAS: the
                  dataset&apos;s permissions), and make sure the folder isn&apos;t mounted with <code>:ro</code>.
                </p>
              </div>
            </div>
          )}

          <div
            data-testid="backup-health"
            className={`flex items-start gap-2 rounded-md border p-3 ${
              problem && problem.kind !== "none"
                ? "border-destructive/40 bg-destructive/10"
                : problem
                  ? "bg-muted"
                  : "border-emerald-600/30 bg-emerald-600/10"
            }`}
          >
            {problem?.kind === "failed" || problem?.kind === "stale" ? (
              <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
            ) : problem ? (
              <CircleDashedIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            ) : (
              <CircleCheckIcon className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            )}
            <div className="min-w-0">
              {problem?.kind === "failed" ? (
                <>
                  <p className="font-medium">The last backup failed ({ago(problem.at)}).</p>
                  <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-xs text-muted-foreground">
                    {problem.message}
                  </pre>
                  {backups.length > 0 && <p className="mt-1 text-muted-foreground">The backups below are still fine.</p>}
                </>
              ) : problem?.kind === "stale" ? (
                <>
                  <p className="font-medium">No new backup since {ago(problem.newest.at)}.</p>
                  <p className="text-muted-foreground">
                    The app makes them while it&apos;s running. Was it stopped? &quot;Back up now&quot; makes one
                    straight away.
                  </p>
                </>
              ) : problem ? (
                <p>No backups yet. The first one is made within a few minutes.</p>
              ) : (
                <p>
                  <span className="font-medium">Backups are working.</span> The last one was {ago(newest.at)} (
                  {formatBytes(newest.size)}).
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <BackupSettingsForm time={status.time} keep={status.keep} />
            <BackupNowButton disabled={cantWrite} />
          </div>
          <p className="text-muted-foreground">
            The time is in the server&apos;s time zone ({serverZone}). Making one before an update is a good idea.
          </p>
        </CardContent>
      </Card>

      {backups.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Saved backups</CardTitle>
            <CardDescription>
              {backups.length} {backups.length === 1 ? "backup" : "backups"}, {formatBytes(status.totalSize)} in
              all, newest first. Download one to keep a copy somewhere else. Restoring one is described under
              &quot;Backups&quot; in the README.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <ul className="divide-y text-sm" aria-label="Saved backups">
              {backups.map((b) => (
                <li key={b.name} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                  <div className="flex min-w-0 flex-col">
                    <span className="font-mono text-xs break-all">{b.name}</span>
                    <span className="text-muted-foreground">
                      {when(b.at)} · {formatBytes(b.size)}
                    </span>
                  </div>
                  <a
                    href={`/api/admin/backups/${b.name}`}
                    download
                    className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium hover:bg-muted"
                    aria-label={`Download ${b.name}`}
                  >
                    <DownloadIcon className="size-4" />
                    Download
                  </a>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
