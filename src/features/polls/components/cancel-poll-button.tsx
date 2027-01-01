"use client";

import { toast } from "sonner";

import { cancelPoll } from "@/features/polls/actions/polls";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm";
import { useServerAction } from "@/hooks/use-server-action";

export function CancelPollButton({ campaignId, pollId }: { campaignId: string; pollId: string }) {
  const confirm = useConfirm();
  const [isPending, run] = useServerAction();

  async function handleCancel() {
    const yes = await confirm({
      title: "Cancel this poll?",
      description: "Votes so far are kept for reference, but nobody can vote any more.",
      confirmLabel: "Cancel poll",
      cancelLabel: "Keep it open",
      destructive: true,
    });
    if (!yes) return;
    run(async () => {
      await cancelPoll(campaignId, pollId);
      toast.success("Poll cancelled.");
    });
  }

  return (
    <Button size="sm" variant="ghost" disabled={isPending} onClick={handleCancel}>
      {isPending ? "Cancelling…" : "Cancel poll"}
    </Button>
  );
}
