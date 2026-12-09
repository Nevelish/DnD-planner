"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Link2Icon, RefreshCwIcon, Link2OffIcon } from "lucide-react";
import type { SheetSyncStatus } from "@prisma/client";

import { linkCharacterSheet, unlinkCharacterSheet } from "@/lib/actions/character";
import type { SheetSite } from "@/lib/gameSystem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { errorMessage } from "@/lib/userError";

const statusCopy: Record<SheetSyncStatus, { label: string; variant: "secondary" | "success" | "destructive" | "outline" }> = {
  NOT_LINKED: { label: "Not linked", variant: "outline" },
  PENDING: { label: "Syncing…", variant: "secondary" },
  SUCCESS: { label: "Synced", variant: "success" },
  FAILED: { label: "Sync failed", variant: "destructive" },
  PRIVATE: { label: "Sheet is private", variant: "destructive" },
};

/** The player links their own character to D&D Beyond or Pathbuilder (by
 * the campaign's game), and syncs it again after changes there. */
export function SheetLinkField({
  campaignId,
  characterId,
  site,
  sheetUrl,
  syncStatus,
}: {
  campaignId: string;
  characterId: string;
  site: SheetSite;
  /** What's linked from this site, if anything. */
  sheetUrl: string | null;
  syncStatus: SheetSyncStatus;
}) {
  const [url, setUrl] = useState(sheetUrl ?? "");
  const [isPending, startTransition] = useTransition();
  const status =
    syncStatus === "PRIVATE" && site.source === "PATHBUILDER"
      ? { label: "Build not found", variant: "destructive" as const }
      : statusCopy[syncStatus];

  function handleLink() {
    if (!url.trim()) return;
    startTransition(async () => {
      try {
        await linkCharacterSheet(campaignId, characterId, url.trim());
        toast.success(`Character synced from ${site.name}.`);
      } catch (e) {
        toast.error(errorMessage(e, "Couldn't sync that sheet."));
      }
    });
  }

  function handleUnlink() {
    startTransition(async () => {
      try {
        await unlinkCharacterSheet(campaignId, characterId);
        setUrl("");
        toast.success("Unlinked. Your character details stay as they are.");
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">{site.name}</span>
        <Badge variant={status.variant}>{status.label}</Badge>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          handleLink();
        }}
      >
        <Input
          aria-label={`${site.name} link`}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={site.placeholder}
          disabled={isPending}
        />
        {sheetUrl ? (
          <>
            <Button type="submit" size="icon" variant="outline" disabled={isPending} aria-label={`Sync from ${site.name}`}>
              <RefreshCwIcon />
            </Button>
            <Button type="button" size="icon" variant="ghost" disabled={isPending} onClick={handleUnlink} aria-label="Unlink">
              <Link2OffIcon />
            </Button>
          </>
        ) : (
          <Button type="submit" variant="outline" disabled={isPending}>
            <Link2Icon /> Link
          </Button>
        )}
      </form>
      <p className="text-xs text-muted-foreground">
        {site.hint} You can always edit the fields above by hand instead.
      </p>
    </div>
  );
}
