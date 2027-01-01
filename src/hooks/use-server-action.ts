"use client";

import { useCallback, useTransition } from "react";
import { toast } from "sonner";

import { errorMessage } from "@/lib/userError";

/**
 * For buttons and forms that call a server action: like React's
 * useTransition, but if the work throws, the person sees why in a toast
 * ("Only the DM can do that.") instead of nothing happening.
 *
 *   const [isPending, run] = useServerAction();
 *   run(async () => {
 *     await cancelPoll(campaignId, pollId);
 *     toast.success("Poll cancelled.");
 *   });
 *
 * Anything after a failed step is skipped, so a success toast never
 * follows an error.
 */
export function useServerAction() {
  const [isPending, startTransition] = useTransition();
  const run = useCallback((work: () => Promise<unknown>) => {
    startTransition(async () => {
      try {
        await work();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }, []);
  return [isPending, run] as const;
}
