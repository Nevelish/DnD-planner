"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowUpIcon, XIcon } from "lucide-react";

import { moveUpWaitlist, removeFromWaitlist } from "@/features/one-shots/actions/oneShots";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/hooks/use-server-action";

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
  const [pending, startTransition] = useServerAction();
  const run = (action: () => Promise<void>, done: string) =>
    startTransition(async () => {
      await action();
      toast.success(done);
      router.refresh();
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
