"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClockIcon, PencilIcon } from "lucide-react";
import { toast } from "sonner";

import { setInWorldDate } from "@/features/sessions/actions/recap";
import { errorMessage } from "@/lib/userError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** When the session happens in the story, under its title. Free text, so
 * it fits any setting's calendar. Editable by whoever the server allows
 * (`canEdit`); everyone else just sees it, if it's set. */
export function InWorldDate({
  campaignId,
  proposalId,
  initialValue,
  previous,
  canEdit,
}: {
  campaignId: string;
  proposalId: string;
  initialValue: string | null;
  /** The last earlier session's in-world date, as a hint while editing. */
  previous: string | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initialValue ?? "");
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();

  if (editing) {
    return (
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            try {
              const { inWorldDate } = await setInWorldDate(campaignId, proposalId, draft);
              setValue(inWorldDate ?? "");
              setEditing(false);
              toast.success(inWorldDate ? "In-world date saved" : "In-world date removed");
              router.refresh();
            } catch (err) {
              toast.error(errorMessage(err));
            }
          });
        }}
      >
        <Input
          aria-label="In-world date"
          autoFocus
          maxLength={100}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setEditing(false);
          }}
          placeholder="e.g. 3rd of Mirtul, 1492 DR"
          className="h-8 max-w-xs"
        />
        {previous && (
          <span className="w-full text-xs text-muted-foreground order-last">
            The session before: {previous}
          </span>
        )}
        <Button type="submit" size="sm" disabled={pending}>
          Save
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={pending}>
          Cancel
        </Button>
      </form>
    );
  }

  if (!value) {
    if (!canEdit) return null;
    return (
      <button
        type="button"
        onClick={() => {
          setDraft("");
          setEditing(true);
        }}
        className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <CalendarClockIcon className="size-4" />
        Add the in-world date
      </button>
    );
  }

  return (
    <div className="flex items-center gap-1.5 text-sm" data-testid="in-world-date">
      <CalendarClockIcon className="size-4 text-muted-foreground" />
      <span className="text-muted-foreground">In the story:</span>
      <span className="font-medium">{value}</span>
      {canEdit && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-7 w-7"
          aria-label="Edit the in-world date"
          onClick={() => {
            setDraft(value);
            setEditing(true);
          }}
        >
          <PencilIcon className="size-3.5" />
        </Button>
      )}
    </div>
  );
}
