"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";

import { retryJob } from "@/features/admin/actions/jobs";
import { errorMessage } from "@/lib/userError";
import { Button } from "@/components/ui/button";

/** Tries a job that gave up again, straight away. */
export function RetryJobButton({ name, id, label }: { name: string; id: string; label: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={pending}
      aria-label={`Try again: ${label}`}
      onClick={() =>
        startTransition(async () => {
          try {
            await retryJob(name, id);
            toast.success("It's back in the queue.");
          } catch (e) {
            toast.error(errorMessage(e));
          }
          router.refresh();
        })
      }
    >
      <RotateCcwIcon className="size-4" />
      {pending ? "Trying…" : "Try again"}
    </Button>
  );
}
