import "server-only";
import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import {
  formatDateOnlyForUser,
  formatSessionDateTimeForUser,
  type DateTimePrefs,
} from "@/lib/sessionDateFormat";
import type { RequestView } from "@/features/requests/components/request-item";

/**
 * Downtime requests and questions to the DM, ready to show. Callers decide
 * who may see which (the DM: all of a campaign's; a player: their own).
 */
export async function loadRequests(
  where: Prisma.DmRequestWhereInput,
  prefs: DateTimePrefs,
  orderBy: Prisma.DmRequestOrderByWithRelationInput = { createdAt: "asc" },
): Promise<(RequestView & { updatedAt: Date })[]> {
  const rows = await prisma.dmRequest.findMany({
    where,
    orderBy,
    select: {
      id: true,
      kind: true,
      body: true,
      status: true,
      answer: true,
      createdAt: true,
      updatedAt: true,
      author: { select: { name: true, email: true } },
      session: { select: { id: true, startsAt: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    body: r.body,
    status: r.status,
    answer: r.answer,
    sentOn: formatDateOnlyForUser(r.createdAt, prefs),
    authorName: r.author.name ?? r.author.email ?? "A player",
    session: r.session ? { id: r.session.id, when: formatSessionDateTimeForUser(r.session.startsAt, prefs) } : null,
    updatedAt: r.updatedAt,
  }));
}

/** How many of a campaign's requests are waiting for the DM. */
export const openRequestCount = (campaignId: string) =>
  prisma.dmRequest.count({ where: { campaignId, status: "OPEN" } });
