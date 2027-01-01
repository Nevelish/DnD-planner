"use client";

import { toast } from "sonner";

import { deleteUser } from "@/features/admin/actions/admin";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useServerAction } from "@/hooks/use-server-action";

type TargetUser = { id: string; name: string | null; email: string | null };

export function DeleteUserDialog({
  user,
  onOpenChange,
}: {
  user: TargetUser | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [isPending, run] = useServerAction();

  function handleDelete() {
    if (!user) return;
    run(async () => {
      await deleteUser(user.id);
      toast.success(`${user.name ?? user.email} was deleted.`);
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={user !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this account?</DialogTitle>
          <DialogDescription>
            This permanently deletes {user?.name ?? user?.email}&apos;s account,
            campaign memberships, characters, and private notes. This can&apos;t
            be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={isPending} onClick={handleDelete}>
            {isPending ? "Deleting…" : "Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
