"use client";

import { toast } from "sonner";
import { XIcon } from "lucide-react";

import { removePollOption } from "@/features/polls/actions/polls";
import { useServerAction } from "@/hooks/use-server-action";
import { useConfirm } from "@/components/confirm";

export function RemovePollDateButton({
  campaignId,
  pollId,
  optionId,
  dateLabel,
}: {
  campaignId: string;
  pollId: string;
  optionId: string;
  dateLabel: string;
}) {
  const [isPending, run] = useServerAction();
  const confirm = useConfirm();

  async function handleRemove() {
    const yes = await confirm({
      title: `Remove ${dateLabel} from the poll?`,
      description: "Any votes on it are lost.",
      confirmLabel: "Remove date",
      destructive: true,
    });
    if (!yes) return;
    run(async () => {
      await removePollOption(campaignId, pollId, optionId);
      toast.success("Date removed.");
    });
  }

  return (
    <button
      type="button"
      onClick={handleRemove}
      disabled={isPending}
      aria-label={`Remove ${dateLabel}`}
      className="rounded-sm p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-50"
    >
      <XIcon className="size-4" />
    </button>
  );
}
