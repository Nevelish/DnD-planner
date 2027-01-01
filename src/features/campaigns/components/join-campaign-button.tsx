"use client";

import { useRouter } from "next/navigation";

import { joinCampaignByCode } from "@/features/campaigns/actions/campaigns";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/hooks/use-server-action";

export function JoinCampaignButton({ inviteCode }: { inviteCode: string }) {
  const router = useRouter();
  const [isPending, run] = useServerAction();

  function handleJoin() {
    run(async () => {
      const { url } = await joinCampaignByCode(inviteCode);
      router.push(url);
    });
  }

  return (
    <Button className="w-full" disabled={isPending} onClick={handleJoin}>
      {isPending ? "Joining…" : "Join as Player"}
    </Button>
  );
}
