"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { clearAllNotifications } from "@/features/notifications/actions/notifications";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { errorMessage } from "@/lib/userError";
import { useRefreshBell } from "@/features/notifications/components/use-refresh-bell";

export function ClearAllNotificationsButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const refreshBell = useRefreshBell();

  function handleClear() {
    startTransition(async () => {
      try {
        await clearAllNotifications();
        setOpen(false);
        toast.success("Notifications cleared.");
        router.refresh();
        // The bell in the header keeps its own copy; update it too.
        await refreshBell();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Clear all
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Clear all notifications?</DialogTitle>
          <DialogDescription>
            This permanently deletes your notification history. This can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={isPending} onClick={handleClear}>
            {isPending ? "Clearing…" : "Clear all"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
