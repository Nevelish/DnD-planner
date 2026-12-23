"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

export function TabNav({
  tabs,
}: {
  tabs: { href: string; label: string }[];
}) {
  const pathname = usePathname();

  return (
    // On phones the tabs wrap onto more rows rather than scroll sideways, where
    // the ones past the edge are easy to miss.
    <nav className="mb-6 flex flex-wrap gap-1 border-b pb-1 sm:flex-nowrap sm:overflow-x-auto sm:pb-0">
      {tabs.map((tab) => {
        // The first tab (Overview) is a prefix of every other tab, so it
        // only counts as active on an exact match.
        const active =
          pathname === tab.href || (tab !== tabs[0] && pathname.startsWith(`${tab.href}/`));
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "whitespace-nowrap rounded-md px-3 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground sm:rounded-none sm:py-2",
              active && "nav-link-active text-foreground max-sm:bg-accent",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
