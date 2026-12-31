"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MapPinIcon, MonitorIcon } from "lucide-react";
import type { SessionFormat } from "@prisma/client";

import { createOneShot } from "@/features/one-shots/actions/oneShots";
import { addMinutesToLocalValue, localInputToISO } from "@/lib/localDateTimeInput";
import { errorMessage } from "@/lib/userError";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { GameSystemSelect } from "@/features/campaigns/components/game-system-select";

const FORMAT_OPTIONS = [
  { value: "IN_PERSON", label: "In person", icon: MapPinIcon },
  { value: "ONLINE", label: "Online", icon: MonitorIcon },
] as const;

const DEFAULT_LENGTH_MINUTES = 240;

/** Converts the datetime-local fields to exact times in the browser's zone. */
function toISO(formData: FormData, ...keys: string[]) {
  for (const key of keys) {
    const value = formData.get(key);
    const iso = typeof value === "string" && value ? localInputToISO(value) : null;
    if (iso) formData.set(key, iso);
  }
}

export function OneShotForm({ channels }: { channels: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [endTouched, setEndTouched] = useState(false);
  const [format, setFormat] = useState<SessionFormat | null>(null);

  function submit(formData: FormData) {
    toISO(formData, "startsAt", "endsAt", "signupClosesAt");
    startTransition(async () => {
      try {
        const { campaignId } = await createOneShot(formData);
        toast.success("One-shot posted. Everyone's been told.");
        router.push(`/campaigns/${campaignId}`);
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <form action={submit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">Name</Label>
        <Input id="name" name="name" required maxLength={100} placeholder="The Sunless Citadel" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="pitch">The pitch</Label>
        <Textarea
          id="pitch"
          name="pitch"
          rows={5}
          maxLength={4000}
          placeholder="What's it about, and what's the vibe? Markdown works."
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="startsAt">Starts</Label>
          <Input
            id="startsAt"
            name="startsAt"
            type="datetime-local"
            required
            value={startsAt}
            onChange={(e) => {
              setStartsAt(e.target.value);
              if (!endTouched) setEndsAt(e.target.value ? addMinutesToLocalValue(e.target.value, DEFAULT_LENGTH_MINUTES) : "");
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="endsAt">Ends</Label>
          <Input
            id="endsAt"
            name="endsAt"
            type="datetime-local"
            min={startsAt || undefined}
            value={endsAt}
            onChange={(e) => {
              setEndsAt(e.target.value);
              setEndTouched(true);
            }}
          />
        </div>
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Where are you playing?</legend>
        <input type="hidden" name="format" value={format ?? ""} />
        <div className="grid grid-cols-2 gap-2">
          {FORMAT_OPTIONS.map(({ value, label, icon: Icon }) => (
            <Button
              key={value}
              type="button"
              variant="outline"
              aria-pressed={format === value}
              onClick={() => setFormat(format === value ? null : value)}
              className={cn(format === value && "border-primary bg-primary/10 text-foreground hover:bg-primary/15")}
            >
              <Icon /> {label}
            </Button>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="location">{format === "ONLINE" ? "Link or platform" : "Address or place"} (optional)</Label>
        <Input id="location" name="location" maxLength={200} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="seats">Seats</Label>
          <Input id="seats" name="seats" type="number" min={1} max={12} defaultValue={4} required />
          <p className="text-xs text-muted-foreground">Players, not counting you.</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="signupClosesAt">Sign-ups close (optional)</Label>
          <Input id="signupClosesAt" name="signupClosesAt" type="datetime-local" max={startsAt || undefined} />
          <p className="text-xs text-muted-foreground">Otherwise they stay open until it starts.</p>
        </div>
      </div>
      <GameSystemSelect />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="characterNote">Characters (optional)</Label>
        <Input
          id="characterNote"
          name="characterNote"
          maxLength={300}
          placeholder="Level 5, bring your own, or: pregens provided"
        />
      </div>
      {channels.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="postTo">Announce it on Discord</Label>
          <select
            id="postTo"
            name="postTo"
            defaultValue={channels[0].id}
            className="h-9 w-full rounded-md border bg-background px-2 text-sm"
          >
            {channels.map((c) => (
              <option key={c.id} value={c.id}>
                In {c.name}&apos;s channel
              </option>
            ))}
            <option value="">Don&apos;t post it on Discord</option>
          </select>
          <p className="text-xs text-muted-foreground">
            The bot posts it with buttons to claim a seat, and keeps the seats on it up to date.
          </p>
        </div>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Posting…" : "Post the one-shot"}
        </Button>
      </div>
    </form>
  );
}
