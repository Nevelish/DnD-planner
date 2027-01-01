"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { awardXp, undoXpAward } from "@/features/characters/actions/xp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import type { XpRules } from "@/features/campaigns/gameSystem";

export type XpSessionOption = {
  id: string;
  label: string;
  /** Characters whose players came to it. */
  cameCharacterIds: string[];
};

/**
 * The GM gives the party XP: an amount (with GM Core's usual ones to pick),
 * what for, which session, and who. Everyone is ticked to start with, as
 * Pathfinder usually keeps the party at one level; those who missed the
 * session are marked, to untick if the table plays it that way.
 */
export function AwardXpDialog({
  campaignId,
  characters,
  sessions,
  presets,
}: {
  campaignId: string;
  characters: { id: string; name: string }[];
  sessions: XpSessionOption[];
  /** The game's usual amounts, as quick picks. */
  presets: XpRules["presets"];
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [sessionId, setSessionId] = useState(sessions[0]?.id ?? "");
  const [picked, setPicked] = useState(() => new Set(characters.map((c) => c.id)));
  const [isPending, startTransition] = useTransition();
  const session = sessions.find((s) => s.id === sessionId);

  function reset() {
    setAmount("");
    setReason("");
    setSessionId(sessions[0]?.id ?? "");
    setPicked(new Set(characters.map((c) => c.id)));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        await awardXp(campaignId, { amount: Number(amount), reason, sessionId: sessionId || null, characterIds: [...picked] });
        toast.success(`Gave ${amount} XP.`);
        setOpen(false);
        reset();
      } catch (err) {
        toast.error(errorMessage(err));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={characters.length === 0}>
          Award XP
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Award XP</DialogTitle>
            <DialogDescription>1000 XP is a level. Players are told, and see it on their cards.</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <Label htmlFor="xp-amount">XP</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="xp-amount"
                type="number"
                inputMode="numeric"
                min={1}
                max={5000}
                required
                className="w-28"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              {presets.map((p) => (
                <Button key={p.amount} type="button" size="sm" variant="ghost" onClick={() => setAmount(String(p.amount))}>
                  {p.label} {p.amount}
                </Button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="xp-reason">For (optional)</Label>
            <Input
              id="xp-reason"
              maxLength={200}
              placeholder="Defeated the ghoul pack"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>

          {sessions.length > 0 && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="xp-session">Session</Label>
              <select
                id="xp-session"
                className="h-9 rounded-md border bg-transparent px-2 text-sm"
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
                <option value="">Not for a session</option>
              </select>
            </div>
          )}

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Who gets it</legend>
            {characters.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={picked.has(c.id)}
                  onChange={(e) => {
                    const next = new Set(picked);
                    if (e.target.checked) next.add(c.id);
                    else next.delete(c.id);
                    setPicked(next);
                  }}
                />
                {c.name}
                {session && !session.cameCharacterIds.includes(c.id) && (
                  <span className="text-xs text-muted-foreground">(wasn&apos;t at this session)</span>
                )}
              </label>
            ))}
          </fieldset>

          <DialogFooter>
            <Button type="submit" disabled={isPending || !amount || picked.size === 0}>
              Give XP
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Takes an award back, for one given by mistake. */
export function UndoXpAwardButton({ campaignId, awardId }: { campaignId: string; awardId: string }) {
  const [isPending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      className="h-7 px-2"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          try {
            await undoXpAward(campaignId, awardId);
            toast.success("XP taken back.");
          } catch (e) {
            toast.error(errorMessage(e));
          }
        })
      }
    >
      Undo
    </Button>
  );
}
