"use client";

import { toast } from "sonner";
import { SendIcon } from "lucide-react";

import { postYearInReview } from "@/features/campaigns/actions/stats";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/hooks/use-server-action";

export function PostYearButton({ campaignId, year }: { campaignId: string; year: number }) {
  const [pending, startTransition] = useServerAction();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await postYearInReview(campaignId, year);
          toast.success("Posted to Discord.");
        })
      }
    >
      <SendIcon /> Post to Discord
    </Button>
  );
}
