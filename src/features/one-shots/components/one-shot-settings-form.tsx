"use client";

import { useTransition } from "react";
import { toast } from "sonner";

import { updateOneShot } from "@/features/one-shots/actions/oneShots";
import { localInputToISO, toLocalInputValue } from "@/lib/localDateTimeInput";
import { errorMessage } from "@/lib/userError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** The DM's one-shot settings: seats (more seats fill from the waitlist
 * straight away), what to bring, and when sign-ups close. */
export function OneShotSettingsForm({
  campaignId,
  seats,
  characterNote,
  signupClosesAt,
}: {
  campaignId: string;
  seats: number;
  characterNote: string | null;
  signupClosesAt: Date | null;
}) {
  const [pending, startTransition] = useTransition();

  function submit(formData: FormData) {
    const closes = formData.get("signupClosesAt");
    formData.set("signupClosesAt", typeof closes === "string" ? (localInputToISO(closes) ?? "") : "");
    startTransition(async () => {
      try {
        await updateOneShot(campaignId, formData);
        toast.success("One-shot saved.");
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <form action={submit} aria-label="Seats and sign-ups" className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="seats">Seats</Label>
          <Input id="seats" name="seats" type="number" min={1} max={12} defaultValue={seats} required />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="signupClosesAt">Sign-ups close (optional)</Label>
          <Input
            id="signupClosesAt"
            name="signupClosesAt"
            type="datetime-local"
            defaultValue={toLocalInputValue(signupClosesAt)}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="characterNote">Characters (optional)</Label>
        <Input id="characterNote" name="characterNote" maxLength={300} defaultValue={characterNote ?? ""} />
      </div>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
