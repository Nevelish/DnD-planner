"use client";

import useSWR from "swr";
import { ExternalLinkIcon } from "lucide-react";

import type { FoundryStatus } from "@/features/campaigns/foundry";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const fetchStatus = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) return null;
  return ((await res.json()) as { status: FoundryStatus | null }).status;
};

/** "Running: curse-of-the-crimson-throne · 3 players in" and the like. */
export function FoundryStatusLine({ campaignId, className }: { campaignId: string; className?: string }) {
  const { data: status } = useSWR(`/api/foundry-status?campaignId=${campaignId}`, fetchStatus, {
    refreshInterval: 60_000,
    revalidateOnFocus: true,
  });
  if (!status || status.state === "unknown") return null;
  const [dot, text] =
    status.state === "running"
      ? [
          "bg-green-600",
          `World running${status.world ? `: ${status.world}` : ""}${
            status.players !== null ? ` · ${status.players} ${status.players === 1 ? "player" : "players"} in` : ""
          }`,
        ]
      : status.state === "idle"
        ? ["bg-amber-500", "Foundry is up, but no world is running yet"]
        : ["bg-red-600", "Foundry isn't answering right now"];
  return (
    <span role="status" className={cn("flex items-center gap-1.5 text-xs text-muted-foreground", className)}>
      <span className={cn("size-2 shrink-0 rounded-full", dot)} aria-hidden />
      {text}
    </span>
  );
}

/** The "Join on Foundry" button, with whether a world is running. */
export function FoundryJoin({ campaignId, url }: { campaignId: string; url: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button asChild size="sm" variant="outline">
        <a href={url} target="_blank" rel="noopener noreferrer">
          <ExternalLinkIcon /> Join on Foundry
        </a>
      </Button>
      <FoundryStatusLine campaignId={campaignId} />
    </div>
  );
}
