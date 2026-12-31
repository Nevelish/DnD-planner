"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { joinCampaignByCode } from "@/features/campaigns/actions/campaigns";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/userError";

export function JoinCampaignButton({ inviteCode }: { inviteCode: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function handleJoin() {
    startTransition(async () => {
      try {
        const { url } = await joinCampaignByCode(inviteCode);
        router.push(url);
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <Button className="w-full" disabled={isPending} onClick={handleJoin}>
      {isPending ? "Joining…" : "Join as Player"}
    </Button>
  );
}
