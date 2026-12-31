import Link from "next/link";
import { CheckCheckIcon, CheckIcon, CircleHelpIcon, MinusIcon, PlaneIcon, UserXIcon, XIcon } from "lucide-react";

import type { AttendanceMark, AttendanceOverview } from "@/features/sessions/attendance";
import { cn } from "@/lib/utils";

const MARK: Record<AttendanceMark, { icon: typeof CheckIcon | null; label: string; className: string }> = {
  came: { icon: CheckCheckIcon, label: "Came", className: "text-green-700 dark:text-green-400" },
  "said-yes": { icon: CheckIcon, label: "Came (said they were in)", className: "text-green-700 dark:text-green-400" },
  "no-show": { icon: UserXIcon, label: "Said they were in, didn't come", className: "text-red-700 dark:text-red-400" },
  maybe: { icon: CircleHelpIcon, label: "Said maybe", className: "text-amber-700 dark:text-amber-400" },
  no: { icon: XIcon, label: "Couldn't make it", className: "text-red-700 dark:text-red-400" },
  away: { icon: PlaneIcon, label: "Away", className: "text-muted-foreground" },
  "no-reply": { icon: MinusIcon, label: "Didn't answer", className: "text-muted-foreground" },
  "not-joined": { icon: null, label: "Not in the campaign yet", className: "" },
};

/**
 * For the DM: who came to the last played sessions, from who they ticked
 * as there, or how each player answered where they haven't. Someone who's
 * missed several in a row may want a catch-up.
 */
export function AttendanceCard({
  campaignId,
  overview,
  dayLabel,
}: {
  campaignId: string;
  overview: AttendanceOverview;
  /** "12 Nov", in the viewer's own date format. */
  dayLabel: (date: Date) => string;
}) {
  if (overview.sessions.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing yet: this fills in as sessions are played.</p>;
  }
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0" aria-label="Attendance">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 bg-card pr-3 pb-2 text-left font-medium">
                Player
              </th>
              {overview.sessions.map((s) => (
                <th key={s.id} scope="col" className="px-1 pb-2 text-center text-xs font-normal whitespace-nowrap text-muted-foreground">
                  <Link
                    href={`/campaigns/${campaignId}/sessions/${s.id}#who-came`}
                    title={[s.title, s.taken ? null : "Who came not ticked yet"].filter(Boolean).join(" · ") || undefined}
                    className="hover:text-foreground hover:underline"
                  >
                    {dayLabel(s.startsAt)}
                  </Link>
                </th>
              ))}
              <th scope="col" className="pb-2 pl-3 text-right text-xs font-normal whitespace-nowrap text-muted-foreground">
                Came
              </th>
            </tr>
          </thead>
          <tbody>
            {overview.players.map((p) => (
              <tr key={p.memberId}>
                <th scope="row" className="sticky left-0 border-t bg-card py-2 pr-3 text-left font-normal">
                  <span className="block whitespace-nowrap">{p.name}</span>
                  {p.missedInARow >= 3 && (
                    <span className="block text-xs whitespace-nowrap text-amber-700 dark:text-amber-400">
                      Missed the last {p.missedInARow}
                      {p.lastCame ? `, last came ${dayLabel(p.lastCame)}` : ""}
                    </span>
                  )}
                </th>
                {p.marks.map((mark, i) => {
                  const { icon: Icon, label, className } = MARK[mark];
                  return (
                    <td key={overview.sessions[i].id} className="border-t px-1 py-2 text-center">
                      {Icon ? (
                        <Icon className={cn("mx-auto size-4", className)} aria-label={label} role="img" />
                      ) : (
                        <span className="sr-only">{label}</span>
                      )}
                    </td>
                  );
                })}
                <td className="border-t py-2 pl-3 text-right whitespace-nowrap tabular-nums">
                  {p.came} of {p.eligible}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {(["came", "said-yes", "no-show", "maybe", "no", "away", "no-reply"] as const)
          .filter((m) => overview.players.some((p) => p.marks.includes(m)))
          .map((m) => {
            const { icon: Icon, label, className } = MARK[m];
            return (
              <span key={m} className="flex items-center gap-1">
                {Icon && <Icon className={cn("size-3.5", className)} aria-hidden />}
                {label}
              </span>
            );
          })}
      </p>
    </div>
  );
}
