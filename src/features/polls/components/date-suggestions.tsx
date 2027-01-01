"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { PlusIcon, SparklesIcon } from "lucide-react";

import { suggestPollDates } from "@/features/calendar/actions/availability";
import type { DateSuggestion, PlayerAnswer } from "@/features/polls/suggestionRules";
import { errorMessage } from "@/lib/userError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const NOT_FREE: Partial<Record<PlayerAnswer, string>> = {
  away: "away",
  busy: "has another session",
  "not-usually": "not usually free",
  unknown: "no info",
};

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * "Not sure which dates to offer?": the evenings in the next four weeks that
 * suit the most players, from their usual availability, away dates and other
 * sessions. Picking one adds it to the poll.
 */
export function DateSuggestions({
  campaignId,
  durationMinutes,
  defaultStartTime,
  picked,
  onPick,
  canAddMore,
}: {
  campaignId: string;
  durationMinutes: number;
  defaultStartTime: string;
  /** Start times (ISO) already in the poll. */
  picked: Set<string>;
  onPick: (startsAt: string) => void;
  canAddMore: boolean;
}) {
  const [startTime, setStartTime] = useState(defaultStartTime);
  const [result, setResult] = useState<Awaited<ReturnType<typeof suggestPollDates>> | null>(null);
  const [isPending, startTransition] = useTransition();

  function suggest() {
    startTransition(async () => {
      try {
        setResult(await suggestPollDates(campaignId, { startTime, durationMinutes }));
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-md bg-muted/50 p-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="suggest-time">Not sure which dates to offer? Starting at</Label>
          <Input id="suggest-time" type="time" className="w-32" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        </div>
        <Button type="button" variant="outline" disabled={isPending || !startTime} onClick={suggest}>
          <SparklesIcon /> {isPending ? "Looking…" : "Suggest dates"}
        </Button>
      </div>

      {result && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            The next four weeks, best first. {result.playersWithAvailability} of {result.playerCount}{" "}
            {result.playerCount === 1 ? "player has" : "players have"} said when they can usually play (on the Calendar
            page); the rest count as no info. Evenings you can&apos;t do are left out.
          </p>
          {result.suggestions.length === 0 ? (
            <p className="text-sm">No evening in the next four weeks works at that time.</p>
          ) : (
            <ul className="flex flex-col divide-y rounded-md border bg-background" aria-label="Suggested dates">
              {result.suggestions.map((s: DateSuggestion) => {
                const others = s.players.filter((p) => p.answer !== "free");
                const added = picked.has(s.startsAt);
                return (
                  <li key={s.startsAt} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className="flex min-w-0 flex-col">
                      <span className="text-sm font-medium">{dateLabel(s.startsAt)}</span>
                      <span className="text-xs text-muted-foreground">
                        {s.free} of {s.players.length} free
                        {others.length > 0 && ` · ${others.map((p) => `${p.name}: ${NOT_FREE[p.answer]}`).join(", ")}`}
                      </span>
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={added || !canAddMore}
                      aria-label={`Add ${dateLabel(s.startsAt)}`}
                      onClick={() => onPick(s.startsAt)}
                    >
                      {added ? "Added" : (<><PlusIcon /> Add</>)}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
