import "server-only";

import { prisma } from "@/lib/prisma";
import { dayOf, groupDay } from "@/features/calendar/away";
import { awayOn } from "@/features/calendar/awayDays";

const SESSIONS = 10;

/** How a player stood for one played session. "came" and "no-show" are from
 * the DM ticking who came; until they do, "said-yes" stands in for "came". */
export type AttendanceMark = "came" | "said-yes" | "no-show" | "maybe" | "no" | "away" | "no-reply" | "not-joined";

type PlayedSession = {
  attendanceTakenAt: Date | null;
  attendance: { memberId: string }[];
  rsvps: { memberId: string; status: string }[];
};

/** Who was at a played session: who the DM ticked, or, until they've done
 * that, who said "I'm in". Member ids. */
export function cameTo(session: PlayedSession): Set<string> {
  return new Set(
    session.attendanceTakenAt
      ? session.attendance.map((a) => a.memberId)
      : session.rsvps.filter((r) => r.status === "YES").map((r) => r.memberId),
  );
}

export type AttendanceOverview = {
  /** The last played sessions, oldest first. */
  sessions: { id: string; title: string | null; startsAt: Date; taken: boolean }[];
  players: {
    memberId: string;
    name: string;
    marks: AttendanceMark[]; // one per session, same order
    came: number;
    /** Sessions held since they joined, of those shown. */
    eligible: number;
    /** Played sessions in a row, up to the latest, they didn't come to. */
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
      select: {
        id: true,
        title: true,
        startsAt: true,
        attendanceTakenAt: true,
        attendance: { select: { memberId: true } },
        rsvps: { select: { memberId: true, status: true } },
      },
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
    sessions: sessions.map(({ id, title, startsAt, attendanceTakenAt }) => ({
      id,
      title,
      startsAt,
      taken: !!attendanceTakenAt,
    })),
    players: players.map((p) => {
      const marks = sessions.map((s): AttendanceMark => {
        const taken = !!s.attendanceTakenAt;
        if (taken && s.attendance.some((a) => a.memberId === p.id)) return "came";
        if (s.startsAt < p.joinedAt) return "not-joined";
        const answer = s.rsvps.find((r) => r.memberId === p.id)?.status;
        if (answer === "YES") return taken ? "no-show" : "said-yes";
        if (answer === "MAYBE") return "maybe";
        if (answer === "NO") return "no";
        return awayOn(away.filter((a) => a.userId === p.userId), groupDay(s.startsAt)).length ? "away" : "no-reply";
      });
      let missedInARow = 0;
      const there = (m: AttendanceMark) => m === "came" || m === "said-yes";
      for (let i = marks.length - 1; i >= 0 && !there(marks[i]) && marks[i] !== "not-joined"; i--) missedInARow++;
      const lastCameAt = marks.findLastIndex(there);
      return {
        memberId: p.id,
        name: p.user.name ?? p.user.email ?? "Someone",
        marks,
        came: marks.filter(there).length,
        eligible: marks.filter((m) => m !== "not-joined").length,
        missedInARow,
        lastCame: lastCameAt >= 0 ? sessions[lastCameAt].startsAt : null,
      };
    }),
  };
}
