"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarSearchIcon, PlusIcon, XIcon } from "lucide-react";

import { createPoll } from "@/features/polls/actions/polls";
import { MAX_POLL_OPTIONS } from "@/features/polls/validations/poll";
import {
  addMinutesToLocalValue,
  localInputToISO,
  toLocalInputValue,
} from "@/lib/localDateTimeInput";
import { DateSuggestions } from "@/features/polls/components/date-suggestions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { AwayWarning } from "@/features/sessions/components/away-warning";
import type { AwayRange } from "@/features/calendar/awayDays";
import { BookedWarning, overlapping } from "@/features/sessions/components/booked-warning";
import type { BookedSession } from "@/features/sessions/doubleBooking";
import { DEFAULT_SESSION_MINUTES } from "@/features/sessions/timing";

const LENGTH_OPTIONS = [2, 3, 4, 5, 6].map((h) => ({ minutes: h * 60, label: `${h} hours` }));

function PollFormFields({
  campaignId,
  away,
  booked,
  defaultStartTime,
  onDone,
}: {
  campaignId: string;
  away: AwayRange[];
  booked: BookedSession[];
  defaultStartTime: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [title, setTitle] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(String(DEFAULT_SESSION_MINUTES));
  const [dates, setDates] = useState(["", "", ""]);

  function setDate(index: number, value: string) {
    setDates((prev) => prev.map((d, i) => (i === index ? value : d)));
  }

  function addDate() {
    // Most polls are "same time, different day" — start the new row a day
    // after the last one the DM filled in.
    const last = [...dates].reverse().find(Boolean) ?? "";
    setDates((prev) => [...prev, last ? addMinutesToLocalValue(last, 24 * 60) : ""]);
  }

  /** A suggested date goes in the first empty row, or a new one. */
  function addSuggested(iso: string) {
    const value = toLocalInputValue(new Date(iso));
    setDates((prev) => {
      const empty = prev.findIndex((d) => !d);
      if (empty >= 0) return prev.map((d, i) => (i === empty ? value : d));
      return prev.length < MAX_POLL_OPTIONS ? [...prev, value] : prev;
    });
  }
  const pickedDates = new Set(dates.map(localInputToISO).filter((d): d is string => !!d));

  function removeDate(index: number) {
    setDates((prev) => prev.filter((_, i) => i !== index));
  }

  function handleSubmit() {
    const formData = new FormData();
    formData.set("title", title);
    formData.set("durationMinutes", durationMinutes);
    for (const value of dates) {
      const iso = localInputToISO(value);
      if (iso) formData.append("options", iso);
    }

    startTransition(async () => {
      try {
        const { pollId } = await createPoll(campaignId, formData);
        toast.success("Poll sent to the party.");
        onDone();
        router.push(`/campaigns/${campaignId}/polls/${pollId}`);
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="poll-title">Session title (optional)</Label>
        <Input
          id="poll-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Session 12: The Dragon's Lair"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="poll-length">Session length</Label>
        <Select value={durationMinutes} onValueChange={setDurationMinutes}>
          <SelectTrigger id="poll-length" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LENGTH_OPTIONS.map((o) => (
              <SelectItem key={o.minutes} value={String(o.minutes)}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <DateSuggestions
        campaignId={campaignId}
        durationMinutes={Number(durationMinutes)}
        defaultStartTime={defaultStartTime}
        picked={pickedDates}
        onPick={addSuggested}
        canAddMore={dates.some((d) => !d) || dates.length < MAX_POLL_OPTIONS}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Dates to choose from</legend>
        {dates.map((value, index) => (
          <div key={index} className="flex flex-col gap-1">
            <div className="flex gap-2">
              <Input
                type="datetime-local"
                aria-label={`Date option ${index + 1}`}
                value={value}
                onChange={(e) => setDate(index, e.target.value)}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove date option ${index + 1}`}
                disabled={dates.length <= 2}
                onClick={() => removeDate(index)}
              >
                <XIcon />
              </Button>
            </div>
            <AwayWarning away={away} value={value} compact />
            <BookedWarning
              clashes={value ? overlapping(booked, value, addMinutesToLocalValue(value, Number(durationMinutes))) : []}
              compact
            />
          </div>
        ))}
        {dates.length < MAX_POLL_OPTIONS && (
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={addDate}>
            <PlusIcon /> Add another date
          </Button>
        )}
      </fieldset>
      <DialogFooter>
        <Button type="button" disabled={isPending} onClick={handleSubmit}>
          {isPending ? "Sending…" : "Send poll"}
        </Button>
      </DialogFooter>
    </div>
  );
}

export function CreatePollDialog({
  campaignId,
  away = [],
  booked = [],
  defaultStartTime = "19:00",
}: {
  campaignId: string;
  away?: AwayRange[];
  /** The campaign's usual start time, for suggesting dates. */
  defaultStartTime?: string;
  /** The DM's own upcoming sessions, to warn about double booking. */
  booked?: BookedSession[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <CalendarSearchIcon /> Find a date
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Find a date that works</DialogTitle>
          <DialogDescription>
            Offer a few dates you could run it. Players mark which ones work
            for them, then you pick the winner.
          </DialogDescription>
        </DialogHeader>
        {open && <PollFormFields
            campaignId={campaignId}
            away={away}
            booked={booked}
            defaultStartTime={defaultStartTime}
            onDone={() => setOpen(false)}
          />}
      </DialogContent>
    </Dialog>
  );
}
