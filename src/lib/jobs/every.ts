// Repeating jobs run on a cron schedule; this turns "every N milliseconds"
// into one. Plain code, so every.test.ts checks it.

/**
 * A cron schedule for running something every `ms` milliseconds, rounded
 * to whole seconds (under a minute), minutes (under an hour) or hours.
 * `precision` is "second" when the schedule has a seconds field.
 */
export function cronEvery(ms: number): { cron: string; precision: "second" | "minute" } {
  const seconds = Math.max(1, Math.round(ms / 1000));
  if (seconds < 60) return { cron: `*/${seconds} * * * * *`, precision: "second" };
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return { cron: `*/${minutes} * * * *`, precision: "minute" };
  return { cron: `0 */${Math.min(23, Math.round(minutes / 60))} * * *`, precision: "minute" };
}
