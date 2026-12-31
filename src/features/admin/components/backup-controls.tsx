"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DatabaseBackupIcon } from "lucide-react";
import { toast } from "sonner";

import { backupNow, saveBackupSettings } from "@/features/admin/actions/admin";
import { errorMessage } from "@/lib/userError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Makes a backup straight away, e.g. before an update. */
export function BackupNowButton({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      disabled={disabled || pending}
      onClick={() =>
        startTransition(async () => {
          try {
            const { name, size } = await backupNow();
            toast.success(`Backup saved: ${name} (${size})`);
          } catch (e) {
            toast.error(errorMessage(e));
          }
          router.refresh();
        })
      }
    >
      <DatabaseBackupIcon className="size-4" />
      {pending ? "Backing up…" : "Back up now"}
    </Button>
  );
}

/** When the nightly backup runs, and how many to keep. */
export function BackupSettingsForm({ time, keep }: { time: string; keep: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState({ time, keep: String(keep) });
  const changed = values.time !== time || values.keep !== String(keep);

  return (
    <form
      className="flex flex-wrap items-end gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(async () => {
          try {
            await saveBackupSettings(formData);
            toast.success("Backup settings saved.");
            router.refresh();
          } catch (err) {
            toast.error(errorMessage(err));
          }
        });
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="backup-time">Every night at</Label>
        <Input
          id="backup-time"
          name="time"
          type="time"
          required
          value={values.time}
          onChange={(e) => setValues((v) => ({ ...v, time: e.target.value }))}
          className="w-32"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="backup-keep">Backups to keep</Label>
        <Input
          id="backup-keep"
          name="keep"
          type="number"
          min={1}
          max={365}
          required
          value={values.keep}
          onChange={(e) => setValues((v) => ({ ...v, keep: e.target.value }))}
          className="w-24"
        />
      </div>
      <Button type="submit" disabled={pending || !changed}>
        Save
      </Button>
    </form>
  );
}
