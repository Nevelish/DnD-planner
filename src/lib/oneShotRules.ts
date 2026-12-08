/** The rules for when a one-shot takes sign-ups. No database access, so
 * pages, posts and actions can all share them. */

export type OneShotSessionState = { startsAt: Date; status: string } | null;

/** Whether the game is still to come (so seats can still change hands). */
export const isUpcoming = (session: OneShotSessionState, now = new Date()) =>
  !!session && (session.status === "PROPOSED" || session.status === "CONFIRMED") && session.startsAt > now;

/** Why nobody can sign up right now, or null if they can. */
export function signupsClosedReason(
  oneShot: { signupClosesAt: Date | null },
  session: OneShotSessionState,
  now = new Date(),
): string | null {
  if (!session || session.status === "CANCELLED") return "This one-shot was cancelled.";
  if (!isUpcoming(session, now)) return "This one-shot has already started.";
  if (oneShot.signupClosesAt && oneShot.signupClosesAt <= now) return "Sign-ups for this one-shot are closed.";
  return null;
}

