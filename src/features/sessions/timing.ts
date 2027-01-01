// When a session starts and ends. Plain values only, so the server, the
// browser and the unit tests (timing.test.ts) all share them.

/** A session without a set length counts as this long, everywhere. */
export const DEFAULT_SESSION_MINUTES = 180;

type Timed = { startsAt: Date; durationMinutes: number | null };

export const sessionMinutes = (session: Pick<Timed, "durationMinutes">) =>
  session.durationMinutes ?? DEFAULT_SESSION_MINUTES;

export function sessionEnd(session: Timed): Date {
  return new Date(session.startsAt.getTime() + sessionMinutes(session) * 60_000);
}

/** Whether the session is over by `now` (it ends exactly at its end time). */
export function hasEnded(session: Timed, now: Date): boolean {
  return sessionEnd(session).getTime() <= now.getTime();
}

/** Whether two stretches of time overlap. Back to back (one ends as the
 * other starts) doesn't count. */
export function overlaps(a: { start: Date; end: Date }, b: { start: Date; end: Date }): boolean {
  return a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime();
}

/** A session as a stretch of time, for `overlaps`. */
export const span = (session: Timed) => ({ start: session.startsAt, end: sessionEnd(session) });
