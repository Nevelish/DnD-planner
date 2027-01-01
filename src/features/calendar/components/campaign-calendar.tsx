"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDaysIcon, ListIcon } from "lucide-react";
import { Calendar, dateFnsLocalizer, type Event } from "react-big-calendar";
import { format, parse, startOfWeek, getDay } from "date-fns";
import { enUS } from "date-fns/locale";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import "react-big-calendar/lib/css/react-big-calendar.css";
import "@/features/calendar/components/campaign-calendar.css";
import { sessionEnd } from "@/features/sessions/timing";

export type CalendarSession = {
  id: string;
  campaignId: string;
  campaignName: string;
  title: string | null;
  startsAt: string;
  durationMinutes: number | null;
  status: "PROPOSED" | "CONFIRMED" | "COMPLETED";
  /** When it is, in the viewer's own format ("Wednesday 30 December at 19:00"). */
  when: string;
};

/** Someone's away dates, shown as an all-day bar. */
export type CalendarAway = {
  key: string;
  title: string;
  startsOn: string; // YYYY-MM-DD
  endsOn: string; // YYYY-MM-DD, inclusive
  mine: boolean;
  /** The days, in the viewer's own format ("24–28 Dec"). */
  label: string;
};

/** Midnight at the start of a "YYYY-MM-DD" day, in the browser's timezone. */
function startOfDay(day: string, addDays = 0) {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date + addDays);
}

type CalendarEvent = Event & { session?: CalendarSession; away?: CalendarAway };

const EVENT_CLASS: Record<CalendarSession["status"], string> = {
  PROPOSED: "rbc-event-proposed",
  CONFIRMED: "rbc-event-confirmed",
  COMPLETED: "rbc-event-completed",
};

const STATUS_LABEL: Record<CalendarSession["status"], string> = {
  PROPOSED: "Proposed",
  CONFIRMED: "Confirmed",
  COMPLETED: "Played",
};

/** On phones, where a month grid has no room for names: what's coming up,
 * sessions and away dates together, soonest first. */
function ComingUp({
  sessions,
  away,
  today,
}: {
  sessions: CalendarSession[];
  away: CalendarAway[];
  today: string;
}) {
  const items = [
    ...sessions
      .filter((s) => s.status !== "COMPLETED")
      .map((s) => ({ key: `s-${s.id}`, sortKey: s.startsAt, session: s })),
    ...away
      .filter((a) => a.endsOn >= today)
      .map((a) => ({ key: `a-${a.key}`, sortKey: a.startsOn, away: a })),
  ].sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  if (items.length === 0) {
    return (
      <p className="p-4 text-sm text-muted-foreground">
        Nothing coming up. Past sessions are in the month view.
      </p>
    );
  }
  return (
    <ul className="divide-y">
      {items.map((item) =>
        "session" in item && item.session ? (
          <li key={item.key}>
            <Link
              href={`/campaigns/${item.session.campaignId}/sessions/${item.session.id}`}
              className="flex items-start justify-between gap-3 px-3 py-3 hover:bg-accent"
            >
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">
                  {item.session.title || "Session"}
                </span>
                <span className="text-sm text-muted-foreground">
                  {item.session.when}
                </span>
                <span className="text-sm text-muted-foreground">
                  {item.session.campaignName}
                </span>
              </span>
              <Badge
                variant={
                  item.session.status === "CONFIRMED" ? "default" : "secondary"
                }
                className="shrink-0"
              >
                {STATUS_LABEL[item.session.status]}
              </Badge>
            </Link>
          </li>
        ) : "away" in item && item.away ? (
          <li key={item.key} className="flex flex-col px-3 py-3 text-sm">
            <span className="font-medium">{item.away.title}</span>
            <span className="text-muted-foreground">{item.away.label}</span>
          </li>
        ) : null,
      )}
    </ul>
  );
}

export function CampaignCalendar({
  sessions,
  away = [],
  weekStartsOn,
  today,
}: {
  sessions: CalendarSession[];
  away?: CalendarAway[];
  weekStartsOn: 0 | 1;
  /** The group's today, "YYYY-MM-DD": the list leaves out what's over. */
  today: string;
}) {
  const router = useRouter();
  // Phones start on the list; from sm up it's always the month.
  const [view, setView] = useState<"list" | "month">("list");

  const localizer = useMemo(
    () =>
      dateFnsLocalizer({
        format,
        parse,
        startOfWeek: () =>
          startOfWeek(new Date(), { locale: enUS, weekStartsOn }),
        getDay,
        locales: { "en-US": enUS },
      }),
    [weekStartsOn],
  );

  const awayEvents: CalendarEvent[] = away.map((a) => ({
    title: a.title,
    start: startOfDay(a.startsOn),
    end: startOfDay(a.endsOn, 1),
    allDay: true,
    away: a,
  }));

  const sessionEvents: CalendarEvent[] = sessions.map((s) => {
    const start = new Date(s.startsAt);
    const end = sessionEnd({ startsAt: start, durationMinutes: s.durationMinutes });
    return {
      title: `${s.title || "Session"} — ${s.campaignName}`,
      start,
      end,
      session: s,
    };
  });

  return (
    <div className="flex flex-col gap-2">
      <div
        className="flex gap-2 sm:hidden"
        role="group"
        aria-label="Calendar view"
      >
        <Button
          size="sm"
          variant={view === "list" ? "default" : "outline"}
          aria-pressed={view === "list"}
          onClick={() => setView("list")}
        >
          <ListIcon /> Coming up
        </Button>
        <Button
          size="sm"
          variant={view === "month" ? "default" : "outline"}
          aria-pressed={view === "month"}
          onClick={() => setView("month")}
        >
          <CalendarDaysIcon /> Month
        </Button>
      </div>
      <div
        className={cn(
          "rounded-lg border bg-card sm:hidden",
          view !== "list" && "hidden",
        )}
      >
        <ComingUp sessions={sessions} away={away} today={today} />
      </div>
      <div
        className={cn(
          "h-[70vh] rounded-lg border bg-card p-2",
          view === "list" && "hidden sm:block",
        )}
      >
        <Calendar<CalendarEvent>
          localizer={localizer}
          events={[...awayEvents, ...sessionEvents]}
          startAccessor="start"
          endAccessor="end"
          views={["month"]}
          defaultView="month"
          onSelectEvent={(event: CalendarEvent) => {
            if (event.session) {
              router.push(
                `/campaigns/${event.session.campaignId}/sessions/${event.session.id}`,
              );
            }
          }}
          eventPropGetter={(event: CalendarEvent) => ({
            className: event.away
              ? event.away.mine
                ? "rbc-event-away rbc-event-away-mine"
                : "rbc-event-away"
              : event.session
                ? EVENT_CLASS[event.session.status]
                : undefined,
          })}
        />
      </div>
    </div>
  );
}
