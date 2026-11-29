"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CalendarX2Icon, CheckIcon, CircleHelpIcon, XIcon } from "lucide-react";

import { respond } from "@/lib/actions/rsvp";
import { Button } from "@/components/ui/button";
import { CancelReasonDialog } from "@/components/sessions/cancel-reason-dialog";
import type { RsvpStatus } from "@prisma/client";
import { errorMessage } from "@/lib/userError";
import type { ClashView } from "@/lib/doubleBooking";

const SUCCESS_MESSAGE = {
  YES: "You're in!",
  MAYBE: "Marked as maybe.",
  NO: "Marked as not attending.",
} as const;

export function RsvpButtonGroup({
  campaignId,
  proposalId,
  currentStatus,
  clashes = [],
}: {
  campaignId: string;
  proposalId: string;
  currentStatus: RsvpStatus;
  /** Other sessions at the same time that this player is already booked for. */
  clashes?: ClashView[];
}) {
  const [isPending, startTransition] = useTransition();
  const [dialogOpen, setDialogOpen] = useState(false);

  function submit(status: "YES" | "MAYBE" | "NO", reason?: string) {
    startTransition(async () => {
      try {
        await respond(campaignId, proposalId, status, reason);
        setDialogOpen(false);
        const clash = clashes[0];
        if (clash && status !== "NO") {
          toast.warning(`${SUCCESS_MESSAGE[status]} It overlaps ${clash.title} (${clash.campaignName}), though.`);
        } else {
          toast.success(SUCCESS_MESSAGE[status]);
        }
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  function handleNoClick() {
    if (currentStatus === "YES") {
      setDialogOpen(true);
    } else {
      submit("NO");
    }
  }

  return (
    <>
      {clashes.length > 0 && currentStatus !== "NO" && (
        <div role="alert" className="flex gap-2 rounded-md border border-amber-600/40 bg-amber-500/10 p-3 text-sm">
          <CalendarX2Icon className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <div className="flex flex-col gap-1">
            <p className="font-medium">This overlaps {clashes.length === 1 ? "another session" : "other sessions"}</p>
            <ul className="flex flex-col gap-1">
              {clashes.map((c) => (
                <li key={c.id}>
                  <Link href={c.href} className="font-medium underline underline-offset-2">
                    {c.title}
                  </Link>{" "}
                  ({c.campaignName}), {c.when}, which {c.reason}.
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <div className="flex gap-2">
        <Button
          size="sm"
          variant={currentStatus === "YES" ? "default" : "outline"}
          disabled={isPending}
          onClick={() => submit("YES")}
        >
          <CheckIcon /> Yes, I&apos;m in
        </Button>
        <Button
          size="sm"
          variant="outline"
          className={
            currentStatus === "MAYBE"
              ? "border-transparent bg-amber-700 text-white hover:bg-amber-700/90 hover:text-white"
              : undefined
          }
          disabled={isPending}
          onClick={() => submit("MAYBE")}
        >
          <CircleHelpIcon /> Maybe
        </Button>
        <Button
          size="sm"
          variant={currentStatus === "NO" ? "destructive" : "outline"}
          disabled={isPending}
          onClick={handleNoClick}
        >
          <XIcon /> Can&apos;t make it
        </Button>
      </div>
      <CancelReasonDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        isPending={isPending}
        onConfirm={(reason) => submit("NO", reason)}
      />
    </>
  );
}
