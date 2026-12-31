import "server-only";
import { cache } from "react";

import { prisma } from "@/lib/prisma";
import { termsFor, type GameTerms } from "@/features/campaigns/gameSystem";

/** The words to use for a campaign's game ("DM" or "GM", …). Once per request. */
export const campaignTerms = cache(async (campaignId: string): Promise<GameTerms> => {
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId }, select: { gameSystem: true } });
  return termsFor(campaign?.gameSystem);
});
