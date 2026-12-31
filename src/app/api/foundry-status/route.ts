import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { getCurrentUserId, getMembership } from "@/lib/permissions";
import { foundryStatus } from "@/features/campaigns/foundry";

/** Whether the campaign's Foundry has a world running, for its members.
 * Asked by the page after it loads, so a slow Foundry never slows it down. */
export async function GET(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const campaignId = new URL(request.url).searchParams.get("campaignId") ?? "";
  if (!(await getMembership(campaignId, userId))) {
    return NextResponse.json({ error: "You are not a member of this campaign." }, { status: 403 });
  }
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId }, select: { foundryUrl: true } });
  if (!campaign?.foundryUrl) return NextResponse.json({ status: null });
  return NextResponse.json({ status: await foundryStatus(campaign.foundryUrl) }, { headers: { "cache-control": "no-store" } });
}
