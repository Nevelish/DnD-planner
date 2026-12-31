"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { saveWeeklyAvailability } from "@/features/calendar/actions/availability";
import { WEEKDAYS, type AvailabilityWindow } from "@/features/calendar/availabilityDays";
import { errorMessage } from "@/lib/userError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const DEFAULT_WINDOW = { startTime: "18:00", endTime: "23:00" };

type Row = { weekday: number; on: boolean; startTime: string; endTime: string };

/**
 * When you can usually play, per weekday. DMs and GMs see it when they make a date
 * poll, as suggested evenings that suit the most people.
 */
export function AvailabilityCard({
  windows,
  weekStartsOn,
  timeZone,
}: {
  windows: AvailabilityWindow[];
  weekStartsOn: 0 | 1;
  timeZone: string;
}) {
  const days = weekStartsOn === 0 ? [WEEKDAYS[6], ...WEEKDAYS.slice(0, 6)] : [...WEEKDAYS];
  const [rows, setRows] = useState<Row[]>(() =>
    days.map((d) => {
      const w = windows.find((x) => x.weekday === d.weekday);
      return { weekday: d.weekday, on: !!w, startTime: w?.startTime ?? DEFAULT_WINDOW.startTime, endTime: w?.endTime ?? DEFAULT_WINDOW.endTime };
    }),
  );
  const [dirty, setDirty] = useState(false);
  const [isPending, startTransition] = useTransition();

  function update(weekday: number, change: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.weekday === weekday ? { ...r, ...change } : r)));
    setDirty(true);
  }

  function save() {
    startTransition(async () => {
      try {
        await saveWeeklyAvailability(
          rows.filter((r) => r.on).map(({ weekday, startTime, endTime }) => ({ weekday, startTime, endTime })),
        );
        setDirty(false);
        toast.success("Saved. Your DMs and GMs will see it when they look for a date.");
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>When you can usually play</CardTitle>
        <CardDescription>
          Tick the days you&apos;re usually free and from when to when. When a DM or GM looks for a date, the
          planner suggests the evenings that suit the most people. Times are in {timeZone.replace(/_/g, " ")} time;
          23:59 means until late. Away dates above still win.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 pb-6">
        <ul className="flex flex-col gap-2" aria-label="Your usual availability">
          {rows.map((row) => {
            const day = WEEKDAYS.find((d) => d.weekday === row.weekday)!;
            return (
              <li key={row.weekday} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <label className="flex w-32 items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={row.on}
                    onChange={(e) => update(row.weekday, { on: e.target.checked })}
                  />
                  {day.name}
                </label>
                <span className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Input
                    type="time"
                    aria-label={`${day.name} from`}
                    className="w-32"
                    disabled={!row.on}
                    value={row.startTime}
                    onChange={(e) => update(row.weekday, { startTime: e.target.value })}
                  />
                  to
                  <Input
                    type="time"
                    aria-label={`${day.name} until`}
                    className="w-32"
                    disabled={!row.on}
                    value={row.endTime}
                    onChange={(e) => update(row.weekday, { endTime: e.target.value })}
                  />
                </span>
              </li>
            );
          })}
        </ul>
        <Button type="button" className="w-fit" disabled={isPending || !dirty} onClick={save}>
          {isPending ? "Saving…" : "Save"}
        </Button>
      </CardContent>
    </Card>
  );
}
