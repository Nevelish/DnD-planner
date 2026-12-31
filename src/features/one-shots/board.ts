import "server-only";

import { prisma } from "@/lib/prisma";
import { completePastSessions } from "@/features/sessions/completeSessions";
import { isUpcoming, signupsClosedReason } from "@/features/one-shots/rules";

const nameOf = (u: { name: string | null; email: string | null }) => u.name ?? u.email ?? "Someone";

export type OneShotViewer = "dm" | "seated" | "waiting" | "none";

/**
 * One-shots as the board shows them, from `viewerId`'s side: whether they
 * run it, have a seat, or are waiting (and where in line). Leaves out the
 * ones the DM removed them from.
 */
export async function loadOneShots(viewerId: string, where: { ids?: string[] } = {}) {
  const ids = where.ids ?? (await prisma.campaign.findMany({ where: { kind: "ONE_SHOT" }, select: { id: true } })).map((c) => c.id);
  await completePastSessions(ids);

  const rows = await prisma.campaign.findMany({
    where: { id: { in: ids }, kind: "ONE_SHOT", removals: { none: { userId: viewerId } } },
    select: {
      id: true,
      name: true,
      description: true,
      characterNote: true,
      seats: true,
      signupClosesAt: true,
      owner: { select: { name: true, email: true } },
      members: {
        orderBy: { joinedAt: "asc" },
        select: { userId: true, role: true, user: { select: { name: true, email: true } } },
      },
      waitlist: {
        orderBy: { position: "asc" },
        select: { userId: true, user: { select: { name: true, email: true } } },
      },
      sessionProposals: {
        where: { status: { not: "DRAFT" } },
        orderBy: { startsAt: "asc" },
        take: 1,
        select: { id: true, startsAt: true, durationMinutes: true, format: true, location: true, status: true },
      },
    },
  });

  return rows.map((c) => {
    const session = c.sessionProposals[0] ?? null;
    const me = c.members.find((m) => m.userId === viewerId);
    const place = c.waitlist.findIndex((w) => w.userId === viewerId);
    const viewer: OneShotViewer = me?.role === "DM" ? "dm" : me ? "seated" : place >= 0 ? "waiting" : "none";
    const players = c.members.filter((m) => m.role === "PLAYER");
    return {
      id: c.id,
      name: c.name,
      pitch: c.description,
      characterNote: c.characterNote,
      seats: c.seats ?? 0,
      signupClosesAt: c.signupClosesAt,
      dm: nameOf(c.owner),
      session,
      seated: players.map((m) => ({ userId: m.userId, name: nameOf(m.user) })),
      waitlist: c.waitlist.map((w) => ({ userId: w.userId, name: nameOf(w.user) })),
      viewer,
      place: place >= 0 ? place + 1 : null,
      upcoming: isUpcoming(session),
      closedReason: signupsClosedReason(c, session),
    };
  });
}

export type OneShotListing = Awaited<ReturnType<typeof loadOneShots>>[number];
