import { CircleAlertIcon, CircleCheckIcon, CircleDashedIcon } from "lucide-react";

import { requireAdminForPage } from "@/lib/permissions";
import { STALE_AFTER_HOURS, ago, backupStatus, formatBytes } from "@/lib/backups";
import { formatSessionDateTimeForUser, getDateTimePrefs } from "@/lib/sessionDateFormat";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** How the nightly backups are doing, read from their folder (mounted into
 * the app read-only). Admins are also told when they fail or stop. */
export default async function AdminBackupsPage() {
  const { userId } = await requireAdminForPage();
  const [status, prefs] = await Promise.all([backupStatus(), getDateTimePrefs(userId)]);
  const when = (date: Date) => formatSessionDateTimeForUser(date, prefs);

  if (!status.visible) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Backups</CardTitle>
          <CardDescription>
            {status.reason === "no-access"
              ? `The backups folder is mounted at ${status.dir}, but the app isn't allowed to read it.`
              : "The app can't see the backups folder, so it can't show them or warn you when one fails."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 pb-6 text-sm">
          {status.reason === "no-access" ? (
            <p>
              Give everyone read access to the backups dataset (on TrueNAS: the dataset&apos;s
              permissions), so the app&apos;s user can list the files. The app never changes them.
            </p>
          ) : (
            <>
              <p>
                Mount the same folder the <code>backup</code> service writes to into the{" "}
                <code>app</code> service too, read-only, at <code>{status.dir}</code>:
              </p>
              <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs">
                {`  app:\n    volumes:\n      - /mnt/…/backups:${status.dir}:ro`}
              </pre>
              <p className="text-muted-foreground">
                See &quot;Backups&quot; in the README. If you don&apos;t run the backup service at all,
                this page is all you&apos;ll see of it.
              </p>
            </>
          )}
        </CardContent>
      </Card>
    );
  }

  const { backups, problem } = status;
  const newest = backups[0];

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Backups</CardTitle>
          <CardDescription>
            A copy of the whole database (notebooks, recaps, pictures, settings), made every night by the
            backup service. Admins get a notification if one fails, or if none has been made for{" "}
            {STALE_AFTER_HOURS} hours.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 pb-6 text-sm">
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
            <div>
              {problem?.kind === "failed" ? (
                <>
                  <p className="font-medium">The last backup failed ({ago(problem.at)}).</p>
                  <p className="text-muted-foreground">
                    The backup container&apos;s log says why. The backups below are still fine.
                  </p>
                </>
              ) : problem?.kind === "stale" ? (
                <>
                  <p className="font-medium">No new backup since {ago(problem.newest.at)}.</p>
                  <p className="text-muted-foreground">Check that the backup container is running.</p>
                </>
              ) : problem ? (
                <p>No backups yet. The backup service makes its first one as soon as it starts.</p>
              ) : (
                <p>
                  <span className="font-medium">Backups are working.</span> The last one was{" "}
                  {ago(newest.at)} ({formatBytes(newest.size)}).
                </p>
              )}
            </div>
          </div>
          {backups.length > 0 && (
            <p className="text-muted-foreground">
              {backups.length} {backups.length === 1 ? "backup" : "backups"} kept, {formatBytes(status.totalSize)}{" "}
              in all, in <code>{status.dir}</code>. Restoring one is described under &quot;Backups&quot; in the
              README.
            </p>
          )}
        </CardContent>
      </Card>

      {backups.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Saved backups</CardTitle>
            <CardDescription>Newest first.</CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <ul className="divide-y text-sm" aria-label="Saved backups">
              {backups.map((b) => (
                <li key={b.name} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
                  <span className="font-mono text-xs break-all">{b.name}</span>
                  <span className="text-muted-foreground">
                    {when(b.at)} · {formatBytes(b.size)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
