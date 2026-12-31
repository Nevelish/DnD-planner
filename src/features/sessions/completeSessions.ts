import "server-only";

import { prisma } from "@/lib/prisma";
import { hasEnded } from "@/features/sessions/timing";

/**
 * Marks sessions whose end time has passed as COMPLETED. Run lazily from
 * page loads, like ensureUpcomingProposals, since there's no background job.
 * Unconfirmed proposals count too: once the evening has gone by, "proposed"
 * no longer means anything — a session that didn't happen should have been
 * cancelled beforehand.
 */
export async function completePastSessions(campaignIds: string[]) {
  if (campaignIds.length === 0) return;
  const now = new Date();

  const started = await prisma.sessionProposal.findMany({
    where: {
      campaignId: { in: campaignIds },
      status: { in: ["PROPOSED", "CONFIRMED"] },
      startsAt: { lt: now },
    },
    select: { id: true, startsAt: true, durationMinutes: true },
  });

  const endedIds = started.filter((p) => hasEnded(p, now)).map((p) => p.id);
  if (endedIds.length === 0) return;

  await prisma.sessionProposal.updateMany({
    where: { id: { in: endedIds }, status: { in: ["PROPOSED", "CONFIRMED"] } },
    data: { status: "COMPLETED" },
  });
}
