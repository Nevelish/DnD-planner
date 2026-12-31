import { formatSessionDateTimeForUser, type DateTimePrefs } from "@/lib/sessionDateFormat";
import { describePlace } from "@/features/sessions/place";
import type { OneShotListing } from "@/features/one-shots/board";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MarkdownRenderer } from "@/components/markdown/markdown-renderer";
import { SeatActions } from "@/features/one-shots/components/seat-actions";

const seatsLeft = (n: number) => `${n} ${n === 1 ? "seat" : "seats"} left`;

/** A one-shot on the board: the pitch, when and where, who has the seats,
 * and the buttons to claim one. */
export function OneShotCard({ oneShot: o, prefs }: { oneShot: OneShotListing; prefs: DateTimePrefs }) {
  const full = o.seated.length >= o.seats;
  const place = o.session ? describePlace(o.session.format, o.session.location) : null;
  const badge =
    o.session?.status === "CANCELLED"
      ? { label: "Cancelled", variant: "destructive" as const }
      : !o.upcoming
        ? { label: "Played", variant: "secondary" as const }
        : full
          ? { label: o.waitlist.length ? `Full · ${o.waitlist.length} waiting` : "Full", variant: "warning" as const }
          : { label: seatsLeft(o.seats - o.seated.length), variant: "success" as const };

  return (
    <Card id={o.id} aria-label={o.name} role="article" className="scroll-mt-20 py-6">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardTitle className="text-lg">{o.name}</CardTitle>
          <Badge variant={badge.variant}>{badge.label}</Badge>
        </div>
        <CardDescription>
          {o.session ? formatSessionDateTimeForUser(o.session.startsAt, prefs) : "No date yet"}
          {place ? ` · ${place}` : ""} · Run by {o.dm}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {o.pitch && <MarkdownRenderer content={o.pitch} />}
        {o.characterNote && (
          <p className="text-sm">
            <span className="font-medium">Characters:</span> {o.characterNote}
          </p>
        )}
        <div className="flex flex-col gap-1 text-sm" data-testid="one-shot-seats">
          <p>
            <span className="font-medium">
              Seats ({o.seated.length}/{o.seats}):
            </span>{" "}
            {o.seated.map((s) => s.name).join(", ") || "nobody yet"}
          </p>
          {o.waitlist.length > 0 && (
            <p>
              <span className="font-medium">Waitlist ({o.waitlist.length}):</span>{" "}
              {o.waitlist.map((w) => w.name).join(", ")}
            </p>
          )}
          {o.upcoming && o.signupClosesAt && !o.closedReason && (
            <p className="text-muted-foreground">
              Sign-ups close {formatSessionDateTimeForUser(o.signupClosesAt, prefs)}.
            </p>
          )}
        </div>
        {o.upcoming && (
          <SeatActions
            campaignId={o.id}
            viewer={o.viewer}
            place={o.place}
            full={full}
            closedReason={o.closedReason}
          />
        )}
      </CardContent>
    </Card>
  );
}
