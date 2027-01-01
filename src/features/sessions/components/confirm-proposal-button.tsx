"use client";

import { toast } from "sonner";
import { CheckCircle2Icon } from "lucide-react";

import { confirmProposal } from "@/features/sessions/actions/sessions";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/hooks/use-server-action";

export function ConfirmProposalButton({
  campaignId,
  proposalId,
}: {
  campaignId: string;
  proposalId: string;
}) {
  const [isPending, run] = useServerAction();

  function handleConfirm() {
    run(async () => {
      await confirmProposal(campaignId, proposalId);
      toast.success("Session confirmed.");
    });
  }

  return (
    <Button size="sm" variant="outline" disabled={isPending} onClick={handleConfirm}>
      <CheckCircle2Icon /> Lock it in
    </Button>
  );
}
