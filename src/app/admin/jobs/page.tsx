import { CircleAlertIcon, CircleCheckIcon } from "lucide-react";

import { requireAdminForPage } from "@/lib/permissions";
import { jobStatus } from "@/lib/jobs/status";
import { ago } from "@/features/admin/backups";
import { formatSessionDateTimeForUser, getDateTimePrefs } from "@/lib/sessionDateFormat";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RetryJobButton } from "@/features/admin/components/retry-job-button";

/** The background job queue: what's waiting, and what gave up. */
export default async function AdminJobsPage() {
  const { userId } = await requireAdminForPage();
  const [{ busy, failed }, prefs] = await Promise.all([jobStatus(), getDateTimePrefs(userId)]);
  const when = (date: Date) => formatSessionDateTimeForUser(date, prefs);
  const retrying = busy.reduce((n, q) => n + q.later, 0);

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Background jobs</CardTitle>
          <CardDescription>
            Discord posts, phone notifications, session reminders, backups and the Trash clean-up happen in the
            background. If Discord or a push service is down, a job is tried again for about an hour before it
            gives up.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 pb-6 text-sm">
          <div
            data-testid="jobs-health"
            className={`flex items-start gap-2 rounded-md border p-3 ${
              failed.length > 0 ? "border-destructive/40 bg-destructive/10" : "border-emerald-600/30 bg-emerald-600/10"
            }`}
          >
            {failed.length > 0 ? (
              <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
            ) : (
              <CircleCheckIcon className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            )}
            <p>
              {failed.length > 0
                ? `${failed.length} ${failed.length === 1 ? "job" : "jobs"} gave up in the last week. They're listed below.`
                : "Nothing has given up in the last week."}
              {retrying > 0 && ` ${retrying} waiting to be tried again.`}
            </p>
          </div>

          {busy.length > 0 ? (
            <ul className="divide-y" aria-label="Waiting jobs">
              {busy.map((q) => (
                <li key={q.name} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                  <span>{q.label}</span>
                  <span className="text-muted-foreground">
                    {[
                      q.running && `${q.running} running`,
                      q.ready && `${q.ready} waiting`,
                      q.later && `${q.later} to try again later`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">Nothing waiting: all caught up.</p>
          )}
        </CardContent>
      </Card>

      {failed.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Gave up</CardTitle>
            <CardDescription>
              Newest first. &quot;Try again&quot; puts one back in the queue, say once Discord is back.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <ul className="divide-y text-sm" aria-label="Jobs that gave up">
              {failed.map((job) => (
                <li key={job.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
                  <div className="flex min-w-0 flex-col">
                    <span className="font-medium">{job.label}</span>
                    <span className="text-muted-foreground">
                      {when(job.at)} ({ago(job.at)}) · tried {job.attempts} {job.attempts === 1 ? "time" : "times"}
                    </span>
                    {job.error && (
                      <span className="font-mono text-xs break-words text-muted-foreground">{job.error}</span>
                    )}
                  </div>
                  <RetryJobButton name={job.name} id={job.id} label={job.label} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
