"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowUpIcon, XIcon } from "lucide-react";

import { moveUpWaitlist, removeFromWaitlist } from "@/features/one-shots/actions/oneShots";
import { errorMessage } from "@/lib/userError";
import { Button } from "@/components/ui/button";

/** The DM's buttons beside someone on the waitlist. */
export function WaitlistControls({
  campaignId,
  userId,
  name,
  first,
}: {
  campaignId: string;
  userId: string;
  name: string;
  first: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<void>, done: string) =>
    startTransition(async () => {
      try {
        await action();
        toast.success(done);
        router.refresh();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });

  return (
    <span className="flex gap-1">
      {!first && (
        <Button
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label={`Move ${name} up`}
          disabled={pending}
          onClick={() => run(() => moveUpWaitlist(campaignId, userId), `Moved ${name} up.`)}
        >
          <ArrowUpIcon />
        </Button>
      )}
      <Button
        size="icon"
        variant="ghost"
        className="size-7"
        aria-label={`Take ${name} off the waitlist`}
        disabled={pending}
        onClick={() => run(() => removeFromWaitlist(campaignId, userId), `${name} is off the waitlist.`)}
      >
        <XIcon />
      </Button>
    </span>
  );
}
