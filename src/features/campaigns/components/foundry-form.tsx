"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { setFoundryUrl } from "@/features/discord/actions/discord";
import { errorMessage } from "@/lib/userError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FoundryStatusLine } from "@/features/sessions/components/foundry-join";

/** The campaign's Foundry VTT address, for "Join on Foundry" on online sessions. */
export function FoundryForm({ campaignId, foundryUrl }: { campaignId: string; foundryUrl: string | null }) {
  const [value, setValue] = useState(foundryUrl ?? "");
  const [isPending, startTransition] = useTransition();

  function save(next: string | null) {
    startTransition(async () => {
      try {
        await setFoundryUrl(campaignId, next);
        if (next === null) setValue("");
        toast.success(next ? "Foundry address saved." : "Foundry address removed.");
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      <Label htmlFor="foundry-url" className="font-medium">
        Foundry address
      </Label>
      <p className="text-muted-foreground">
        The address players open Foundry with. Upcoming sessions that aren&apos;t in person get a{" "}
        <span className="font-medium text-foreground">Join on Foundry</span> button, here and on the bot&apos;s Discord
        posts, with whether a world is running.
      </p>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          save(value.trim() || null);
        }}
      >
        <Input
          id="foundry-url"
          type="url"
          inputMode="url"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="https://foundry.example.com"
          className="sm:max-w-80"
        />
        <div className="flex gap-2">
          <Button type="submit" variant="outline" disabled={isPending || !value.trim() || value.trim() === foundryUrl}>
            Save
          </Button>
          {foundryUrl && (
            <Button type="button" variant="ghost" disabled={isPending} onClick={() => save(null)}>
              Remove
            </Button>
          )}
        </div>
      </form>
      {foundryUrl && <FoundryStatusLine campaignId={campaignId} />}
    </div>
  );
}
