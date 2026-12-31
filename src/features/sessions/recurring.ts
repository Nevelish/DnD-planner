import "server-only";

import { prisma } from "@/lib/prisma";
import { getLastSessionPlace } from "@/features/sessions/lastPlace";
import { createNotification } from "@/features/notifications/notifications";
import { DEFAULT_SESSION_MINUTES } from "@/features/sessions/timing";
import { nextDraftStart } from "@/features/sessions/schedule";

/**
 * Lazily generates the next DRAFT session proposal for a campaign's active
 * recurring rule, if one is due within its lead time window. Called from
 * page loads (dashboard, calendar, campaign overview) rather than a cron —
 * see plan's judgment calls for why.
 */
export async function ensureUpcomingProposals(campaignId: string) {
  const rule = await prisma.recurringRule.findFirst({
    where: { campaignId, isActive: true },
    include: { campaign: true },
  });
  if (!rule) return;

  const now = new Date();

  // If this rule already has a pending (not yet past, not cancelled)
  // proposal, there's nothing to do — generating is strictly "one at a
  // time" so repeated page loads don't spawn duplicate drafts.
  const pending = await prisma.sessionProposal.findFirst({
    where: {
      recurringRuleId: rule.id,
      status: { in: ["DRAFT", "PROPOSED", "CONFIRMED"] },
      startsAt: { gte: now },
    },
  });
  if (pending) return;

  const lastProposal = await prisma.sessionProposal.findFirst({
    where: { recurringRuleId: rule.id },
    orderBy: { startsAt: "desc" },
  });

  // When the next draft is due (schedule.ts), or null if not yet.
  const nextOccurrence = nextDraftStart(rule, lastProposal?.startsAt ?? null, now);
  if (!nextOccurrence) return;

  await prisma.sessionProposal.create({
    data: {
      campaignId,
      proposedById: rule.campaign.ownerId,
      startsAt: nextOccurrence,
      durationMinutes: lastProposal?.durationMinutes ?? DEFAULT_SESSION_MINUTES,
      ...(await getLastSessionPlace(campaignId)),
      status: "DRAFT",
      recurringRuleId: rule.id,
    },
  });

  await createNotification({
    recipientId: rule.campaign.ownerId,
    campaignId,
    type: "RECURRING_DRAFT_READY",
    title: `A draft session is ready for ${rule.campaign.name}`,
    link: `/campaigns/${campaignId}`,
  });
}
