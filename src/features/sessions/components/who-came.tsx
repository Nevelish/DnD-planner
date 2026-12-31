"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { recordAttendance } from "@/features/sessions/actions/attendance";
import { errorMessage } from "@/lib/userError";
import type { AvatarUser } from "@/lib/avatar";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/ui/user-avatar";

export type WhoCamePlayer = {
  memberId: string;
  name: string;
  user: AvatarUser;
  /** How they answered: "Going", "Maybe", "Can't make it", "No answer". */
  answer: string;
};

/**
 * For the DM, once a session has started: tick who actually came. Starts
 * from who said "I'm in" until the DM has saved a list of their own.
 */
export function WhoCame({
  campaignId,
  proposalId,
  players,
  initialTicked,
  taken,
}: {
  campaignId: string;
  proposalId: string;
  players: WhoCamePlayer[];
  initialTicked: string[];
  /** Whether the DM has saved who came before. */
  taken: boolean;
}) {
  const router = useRouter();
  const [ticked, setTicked] = useState(() => new Set(initialTicked));
  const [saved, setSaved] = useState(taken);
  const [dirty, setDirty] = useState(false);
  const [pending, startTransition] = useTransition();

  if (players.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No players in this campaign yet.
      </p>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          try {
            await recordAttendance(campaignId, proposalId, [...ticked]);
            setSaved(true);
            setDirty(false);
            toast.success(`Saved: ${ticked.size} of ${players.length} came.`);
            router.refresh();
          } catch (err) {
            toast.error(errorMessage(err));
          }
        });
      }}
    >
      <fieldset className="flex flex-col divide-y rounded-lg border">
        <legend className="sr-only">Who came</legend>
        {players.map((p) => (
          <label
            key={p.memberId}
            className="flex cursor-pointer items-center gap-3 px-4 py-3 text-sm"
          >
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={ticked.has(p.memberId)}
              onChange={(e) => {
                const next = new Set(ticked);
                if (e.target.checked) next.add(p.memberId);
                else next.delete(p.memberId);
                setTicked(next);
                setDirty(true);
              }}
            />
            <UserAvatar user={p.user} className="size-7" />
            <span className="min-w-0 flex-1 font-medium">{p.name}</span>
            <span className="text-xs whitespace-nowrap text-muted-foreground">
              Said: {p.answer}
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending || (saved && !dirty)}>
          {saved && !dirty ? "Saved" : "Save who came"}
        </Button>
        <span className="text-sm text-muted-foreground">
          {saved
            ? dirty
              ? "Not saved yet."
              : `${ticked.size} of ${players.length} came.`
            : "Not saved yet: until you do, whoever said “I'm in” counts as there."}
        </span>
      </div>
    </form>
  );
}
