// Weekly availability as plain values, shared by the server and the
// browser: one window per weekday, "HH:mm" in the group's timezone.

export type AvailabilityWindow = { weekday: number; startTime: string; endTime: string };

/** 1 = Monday … 7 = Sunday. */
export const WEEKDAYS = [
  { weekday: 1, name: "Monday", short: "Mon" },
  { weekday: 2, name: "Tuesday", short: "Tue" },
  { weekday: 3, name: "Wednesday", short: "Wed" },
  { weekday: 4, name: "Thursday", short: "Thu" },
  { weekday: 5, name: "Friday", short: "Fri" },
  { weekday: 6, name: "Saturday", short: "Sat" },
  { weekday: 7, name: "Sunday", short: "Sun" },
] as const;

/** "19:30" → 1170; "24:00" → 1440. Null if it isn't a time. */
export function minutesOf(time: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(time);
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[2]) < 60 && minutes <= 1440 ? minutes : null;
}

/** "Fri, Sat evenings", roughly, for showing someone's usual availability. */
export function describeAvailability(windows: AvailabilityWindow[]) {
  return WEEKDAYS.filter((d) => windows.some((w) => w.weekday === d.weekday))
    .map((d) => {
      const w = windows.find((x) => x.weekday === d.weekday)!;
      return `${d.short} ${w.startTime}–${w.endTime}`;
    })
    .join(", ");
}
