"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { setDiscordRole } from "@/lib/actions/discord";
import { errorMessage } from "@/lib/userError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Which Discord role, if any, announcements to the whole group @mention
 * instead of each player. Works for the bot and the webhook alike.
 */
export function DiscordRoleForm({
  campaignId,
  roleId,
  roleName,
  botConnected,
}: {
  campaignId: string;
  roleId: string | null;
  roleName: string | null;
  botConnected: boolean;
}) {
  const [value, setValue] = useState(roleId ?? "");
  const [isPending, startTransition] = useTransition();

  function save(next: string | null) {
    startTransition(async () => {
      try {
        await setDiscordRole(campaignId, next);
        if (next === null) setValue("");
        toast.success(next ? "Announcements will @mention that role." : "Announcements will @mention each player again.");
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      <Label htmlFor="discord-role" className="font-medium">
        @mention a role instead of each player
      </Label>
      <p className="text-muted-foreground">
        {roleId ? (
          <>
            Announcements @mention <span className="font-medium text-foreground">{roleName ? `@${roleName}` : `role ${roleId}`}</span>.
          </>
        ) : (
          "Announcements @mention each player who has a Discord account on file."
        )}{" "}
        A role covers news for everyone: a new session, a change of time or place, a cancellation, a new date poll.
        Reminders and nudges still mention just the people they&apos;re for.{" "}
        {botConnected
          ? "In the channel, /planner role @YourRole sets it, or paste the role's ID here."
          : "Paste the role's ID: in Discord, turn on Developer Mode, then right-click the role and Copy Role ID."}{" "}
        The role needs &ldquo;Allow anyone to @mention this role&rdquo; turned on in Server Settings → Roles.
      </p>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          save(value.trim() || null);
        }}
      >
        <Input
          id="discord-role"
          inputMode="numeric"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Role ID, like 123456789012345678"
          className="sm:max-w-72"
        />
        <div className="flex gap-2">
          <Button type="submit" variant="outline" disabled={isPending || !value.trim() || value.trim() === roleId}>
            Save role
          </Button>
          {roleId && (
            <Button type="button" variant="ghost" disabled={isPending} onClick={() => save(null)}>
              Mention each player
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
