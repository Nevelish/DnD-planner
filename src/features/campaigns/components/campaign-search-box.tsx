"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { SearchIcon } from "lucide-react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * The campaign's search box, in its header. A plain GET form to the search
 * page, so results have their own URL. On that page it shows what was
 * searched for. On phones, where the header has no room to spare, it's an
 * icon that opens the search page, which has the box.
 */
export function CampaignSearchBox({ campaignId }: { campaignId: string }) {
  const action = `/campaigns/${campaignId}/search`;
  const onSearchPage = usePathname() === action;
  const q = useSearchParams().get("q") ?? "";
  const value = onSearchPage ? q : "";

  return (
    <>
      {!onSearchPage && (
        <Link
          href={action}
          aria-label="Search this campaign"
          className="ml-auto inline-flex size-10 items-center justify-center rounded-md border bg-background text-muted-foreground hover:text-foreground sm:hidden"
        >
          <SearchIcon className="size-4" aria-hidden />
        </Link>
      )}
      <form
        action={action}
        role="search"
        className={cn("relative w-full sm:ml-auto sm:w-64", !onSearchPage && "max-sm:hidden")}
      >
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
    </>
  );
}
