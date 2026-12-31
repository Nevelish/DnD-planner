import { Suspense } from "react";
import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireMembershipForPage } from "@/lib/permissions";
import { Badge } from "@/components/ui/badge";
import { TabNav } from "@/components/layout/tab-nav";
import { CampaignSearchBox } from "@/features/campaigns/components/campaign-search-box";
import { openRequestCount } from "@/features/requests/requests";
import { termsFor } from "@/features/campaigns/gameSystem";
import { GameTermsProvider } from "@/features/campaigns/components/game-terms";

export default async function CampaignLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ campaignId: string }>;
}) {
  const { campaignId } = await params;
  const { membership } = await requireMembershipForPage(campaignId);

  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { name: true, kind: true, gameSystem: true },
  });
  if (!campaign) notFound();

  const isDM = membership.role === "DM";
  const terms = termsFor(campaign.gameSystem);
  const waiting = isDM ? await openRequestCount(campaignId) : 0;

  const tabs = [
    { href: `/campaigns/${campaignId}`, label: "Overview" },
    { href: `/campaigns/${campaignId}/sessions`, label: "Sessions" },
    { href: `/campaigns/${campaignId}/roster`, label: "Roster" },
    { href: `/campaigns/${campaignId}/notes`, label: "Notes" },
    { href: `/campaigns/${campaignId}/requests`, label: waiting ? `Requests (${waiting})` : "Requests" },
    { href: `/campaigns/${campaignId}/stats`, label: "Stats" },
    { href: `/campaigns/${campaignId}/safety`, label: "Safety" },
    { href: `/campaigns/${campaignId}/members`, label: "Members" },
    ...(isDM
      ? [{ href: `/campaigns/${campaignId}/settings`, label: "Settings" }]
      : []),
  ];

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="font-display text-xl font-semibold tracking-tight sm:text-2xl">{campaign.name}</h1>
        <Badge variant={isDM ? "default" : "secondary"}>
          {isDM ? terms.gm : "Player"}
        </Badge>
        {campaign.kind === "ONE_SHOT" && <Badge variant="outline">One-shot</Badge>}
        <Suspense>
          <CampaignSearchBox campaignId={campaignId} />
        </Suspense>
      </div>
      <TabNav tabs={tabs} />
      <GameTermsProvider terms={terms}>{children}</GameTermsProvider>
    </div>
  );
}
