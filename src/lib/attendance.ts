import "server-only";

import { prisma } from "@/lib/prisma";
import { dayOf, groupDay } from "@/lib/away";
import { awayOn } from "@/lib/awayDays";

const SESSIONS = 10;

/** How a player stood for one played session. "came" is an "I'm in": the
 * planner doesn't record who actually turned up. */
export type AttendanceMark = "came" | "maybe" | "no" | "away" | "no-reply" | "not-joined";

export type AttendanceOverview = {
  /** The last played sessions, oldest first. */
  sessions: { id: string; title: string | null; startsAt: Date }[];
  players: {
    memberId: string;
    name: string;
    marks: AttendanceMark[]; // one per session, same order
    came: number;
    /** Sessions held since they joined, of those shown. */
    eligible: number;
    /** Played sessions in a row, up to the latest, they didn't say they'd come to. */
    missedInARow: number;
    lastCame: Date | null;
  }[];
};

/** For the DM: who came to the campaign's last ten played sessions. */
export async function attendanceOverview(campaignId: string): Promise<AttendanceOverview> {
  const [latest, players] = await Promise.all([
    prisma.sessionProposal.findMany({
      where: { campaignId, status: "COMPLETED" },
      orderBy: { startsAt: "desc" },
      take: SESSIONS,
      select: { id: true, title: true, startsAt: true, rsvps: { select: { memberId: true, status: true } } },
    }),
    prisma.campaignMember.findMany({
      where: { campaignId, role: "PLAYER" },
      orderBy: { joinedAt: "asc" },
      select: { id: true, userId: true, joinedAt: true, user: { select: { name: true, email: true } } },
    }),
  ]);
  const sessions = [...latest].reverse();
  if (sessions.length === 0) return { sessions: [], players: [] };

  // Away dates around those sessions, including ones that have ended.
  const away = (
    await prisma.awayPeriod.findMany({
      where: {
        userId: { in: players.map((p) => p.userId) },
        endsOn: { gte: new Date(groupDay(sessions[0].startsAt)) },
        startsOn: { lte: new Date(groupDay(sessions.at(-1)!.startsAt)) },
      },
      select: { userId: true, startsOn: true, endsOn: true },
    })
  ).map((a) => ({ userId: a.userId, startsOn: dayOf(a.startsOn), endsOn: dayOf(a.endsOn) }));

  return {
    sessions: sessions.map(({ id, title, startsAt }) => ({ id, title, startsAt })),
    players: players.map((p) => {
      const marks = sessions.map((s): AttendanceMark => {
        if (s.startsAt < p.joinedAt) return "not-joined";
        const answer = s.rsvps.find((r) => r.memberId === p.id)?.status;
        if (answer === "YES") return "came";
        if (answer === "MAYBE") return "maybe";
        if (answer === "NO") return "no";
        return awayOn(away.filter((a) => a.userId === p.userId), groupDay(s.startsAt)).length ? "away" : "no-reply";
      });
      let missedInARow = 0;
      for (let i = marks.length - 1; i >= 0 && marks[i] !== "came" && marks[i] !== "not-joined"; i--) missedInARow++;
      const lastCameAt = marks.lastIndexOf("came");
      return {
        memberId: p.id,
        name: p.user.name ?? p.user.email ?? "Someone",
        marks,
        came: marks.filter((m) => m === "came").length,
        eligible: marks.filter((m) => m !== "not-joined").length,
        missedInARow,
        lastCame: lastCameAt >= 0 ? sessions[lastCameAt].startsAt : null,
      };
    }),
  };
}
