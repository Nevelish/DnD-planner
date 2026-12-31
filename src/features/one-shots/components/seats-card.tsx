import type { OneShotListing } from "@/features/one-shots/board";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SeatActions } from "@/features/one-shots/components/seat-actions";
import { WaitlistControls } from "@/features/one-shots/components/waitlist-controls";

/** A one-shot's seats and waitlist, on its own page. The DM can reorder or
 * trim the waitlist (and remove players on the Members tab). */
export function SeatsCard({ oneShot: o }: { oneShot: OneShotListing }) {
  const isDM = o.viewer === "dm";
  return (
    <Card aria-label="Seats" role="region">
      <CardHeader>
        <CardTitle>
          Seats ({o.seated.length}/{o.seats})
        </CardTitle>
        <CardDescription>
          {o.upcoming
            ? o.closedReason ?? (o.seated.length >= o.seats ? "Full. The waitlist gets the next seat that frees up." : "Open on the One-shots page.")
            : "This one-shot is over."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 pb-6 text-sm">
        <ol className="flex flex-col gap-1" aria-label="Seated players">
          {o.seated.map((s) => (
            <li key={s.userId}>{s.name}</li>
          ))}
          {o.seated.length === 0 && <li className="text-muted-foreground">Nobody yet.</li>}
        </ol>
        {o.waitlist.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className="font-medium">Waitlist</p>
            <ol className="flex flex-col gap-1" aria-label="Waitlist">
              {o.waitlist.map((w, i) => (
                <li key={w.userId} className="flex items-center justify-between gap-2">
                  <span>
                    {i + 1}. {w.name}
                  </span>
                  {isDM && <WaitlistControls campaignId={o.id} userId={w.userId} name={w.name} first={i === 0} />}
                </li>
              ))}
            </ol>
          </div>
        )}
        {o.upcoming && !isDM && (
          <SeatActions
            campaignId={o.id}
            viewer={o.viewer}
            place={o.place}
            full={o.seated.length >= o.seats}
            closedReason={o.closedReason}
            showOpen={false}
          />
        )}
      </CardContent>
    </Card>
  );
}
