"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { SendIcon } from "lucide-react";

import { postYearInReview } from "@/features/campaigns/actions/stats";
import { errorMessage } from "@/lib/userError";
import { Button } from "@/components/ui/button";

export function PostYearButton({ campaignId, year }: { campaignId: string; year: number }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            await postYearInReview(campaignId, year);
            toast.success("Posted to Discord.");
          } catch (e) {
            toast.error(errorMessage(e));
          }
        })
      }
    >
      <SendIcon /> Post to Discord
    </Button>
  );
}
