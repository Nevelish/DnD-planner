"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { clearAllNotifications } from "@/features/notifications/actions/notifications";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm";
import { useRefreshBell } from "@/features/notifications/components/use-refresh-bell";
import { useServerAction } from "@/hooks/use-server-action";

export function ClearAllNotificationsButton() {
  const router = useRouter();
  const confirm = useConfirm();
  const [isPending, run] = useServerAction();
  const refreshBell = useRefreshBell();

  async function handleClear() {
    const yes = await confirm({
      title: "Clear all notifications?",
      description: "This permanently deletes your notification history. This can't be undone.",
      confirmLabel: "Clear all",
      destructive: true,
    });
    if (!yes) return;
    run(async () => {
      await clearAllNotifications();
      toast.success("Notifications cleared.");
      router.refresh();
      // The bell in the header keeps its own copy; update it too.
      await refreshBell();
    });
  }

  return (
    <Button variant="outline" size="sm" disabled={isPending} onClick={handleClear}>
      {isPending ? "Clearing…" : "Clear all"}
    </Button>
  );
}
