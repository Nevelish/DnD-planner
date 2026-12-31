import { CalendarX2Icon } from "lucide-react";

import type { BookedSession, ClashView } from "@/features/sessions/doubleBooking";
import { cn } from "@/lib/utils";

/** The sessions in `booked` that overlap a start and end time ("YYYY-MM-DDTHH:mm"
 * datetime-local values, read in the browser's timezone), other than `exceptId`. */
export function overlapping(booked: BookedSession[], startsAt: string, endsAt: string, exceptId?: string) {
  const start = new Date(startsAt).getTime();
  const end = new Date(endsAt || startsAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return [];
  return booked.filter(
    (b) => b.id !== exceptId && new Date(b.startsAt).getTime() < Math.max(end, start + 1) && new Date(b.endsAt).getTime() > start,
  );
}

/**
 * "You're already booked then: …" under a date or the time inputs, when the chosen
 * time overlaps another session the DM is running or playing in. Only a
 * warning: saving still works.
 */
export function BookedWarning({ clashes, compact = false }: { clashes: ClashView[]; compact?: boolean }) {
  if (clashes.length === 0) return null;
  return (
    <div
      role="status"
      className={cn("flex items-start gap-1.5 text-amber-700 dark:text-amber-400", compact ? "text-xs" : "text-sm")}
    >
      <CalendarX2Icon className={cn("mt-0.5 shrink-0", compact ? "size-3" : "size-3.5")} aria-hidden />
      <span>
        You&apos;re already booked then:{" "}
        {clashes.map((c, i) => (
          <span key={c.id}>
            {i > 0 && "; "}
            <strong>{c.title}</strong> ({c.campaignName}), {c.when}, which {c.reason}
          </span>
        ))}
        .
      </span>
    </div>
  );
}
