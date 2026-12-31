"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { claimSeat, leaveOneShot } from "@/features/one-shots/actions/oneShots";
import { errorMessage } from "@/lib/userError";
import { Button } from "@/components/ui/button";
import type { OneShotViewer } from "@/features/one-shots/board";

/**
 * What someone can do about a one-shot: claim a seat (or join the waitlist
 * once it's full), give their seat up, or leave the waitlist. Giving up a
 * seat asks once more, since it goes straight to the next person in line.
 */
export function SeatActions({
  campaignId,
  viewer,
  place,
  full,
  closedReason,
  showOpen = true,
}: {
  campaignId: string;
  viewer: OneShotViewer;
  place: number | null;
  full: boolean;
  closedReason: string | null;
  /** A link to the one-shot's own page, for those in it. */
  showOpen?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);

  const run = (action: () => Promise<string>) =>
    startTransition(async () => {
      try {
        toast.success(await action());
        setConfirming(false);
        router.refresh();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });

  const claim = () =>
    run(async () => {
      const result = await claimSeat(campaignId);
      if ("position" in result) return `It's full, so you're #${result.position} on the waitlist.`;
      return result.outcome === "seated" ? "You've got a seat!" : "You already have a seat.";
    });
  const leave = () =>
    run(async () => ((await leaveOneShot(campaignId)).hadSeat ? "You gave up your seat." : "You're off the waitlist."));

  const open = showOpen && (viewer === "dm" || viewer === "seated") && (
    <Button asChild size="sm" variant="outline">
      <Link href={`/campaigns/${campaignId}`}>Open</Link>
    </Button>
  );

  if (viewer === "dm") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">You&apos;re running this one.</p>
        {open}
      </div>
    );
  }

  if (viewer === "seated") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium">You have a seat.</p>
        {open}
        {confirming ? (
          <>
            <Button size="sm" variant="destructive" disabled={pending} onClick={leave}>
              Yes, give it up
            </Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>
              Keep it
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
            Give up my seat
          </Button>
        )}
      </div>
    );
  }

  if (viewer === "waiting") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium">
          You&apos;re #{place} on the waitlist. You&apos;ll get a seat as soon as one comes free.
        </p>
        <Button size="sm" variant="ghost" disabled={pending} onClick={leave}>
          Leave the waitlist
        </Button>
      </div>
    );
  }

  if (closedReason) return <p className="text-sm text-muted-foreground">{closedReason}</p>;
  return (
    <Button size="sm" className="self-start" variant={full ? "outline" : "default"} disabled={pending} onClick={claim}>
      {full ? "Join the waitlist" : "Claim a seat"}
    </Button>
  );
}
