"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { SearchIcon } from "lucide-react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * The campaign's search box, in its header. A plain GET form to the search
 * page, so results have their own URL. On that page it shows what was
 * searched for.
 */
export function CampaignSearchBox({ campaignId, className }: { campaignId: string; className?: string }) {
  const action = `/campaigns/${campaignId}/search`;
  const onSearchPage = usePathname() === action;
  const q = useSearchParams().get("q") ?? "";
  const value = onSearchPage ? q : "";

  return (
    <form action={action} role="search" className={cn("relative", className)}>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        // A new search remounts it with the new words in.
        key={value}
        type="search"
        name="q"
        defaultValue={value}
        autoFocus={onSearchPage && !q}
        maxLength={100}
        placeholder="Search this campaign"
        aria-label="Search this campaign"
        className="pl-8"
      />
    </form>
  );
}
