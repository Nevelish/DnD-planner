import Link from "next/link";

import { prisma, prismaIncludingDeleted } from "@/lib/prisma";
import { requireUserId } from "@/lib/permissions";
import { purgeDate } from "@/features/notebooks/trash";
import { formatCompactDateTimeForUser, formatDateOnlyForUser, getDateTimePrefs } from "@/lib/sessionDateFormat";
import { CampaignTrash } from "@/features/campaigns/components/campaign-trash";
import { Button } from "@/components/ui/button";
import { CampaignCard } from "@/features/campaigns/components/campaign-card";
import { JoinByCodeDialog } from "@/features/campaigns/components/join-by-code-dialog";

export default async function CampaignsPage() {
  const userId = await requireUserId();
  const memberships = await prisma.campaignMember.findMany({
    where: { userId, campaign: { kind: "CAMPAIGN" } }, // one-shots are on their own page
    include: { campaign: true },
    orderBy: { campaign: { updatedAt: "desc" } },
  });
  // Campaigns and one-shots you deleted: only their owner sees them, here.
  const [trashed, prefs] = await Promise.all([
    prismaIncludingDeleted.campaign.findMany({
      where: { ownerId: userId, deletedAt: { not: null } },
      select: { id: true, name: true, kind: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
    }),
    getDateTimePrefs(userId),
  ]);

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Your campaigns</h1>
        <div className="flex gap-2">
          <JoinByCodeDialog />
          <Button asChild>
            <Link href="/campaigns/new">New campaign</Link>
          </Button>
        </div>
      </div>
      {memberships.length === 0 ? (
        <p className="text-muted-foreground">
          You&apos;re not in any campaigns yet. Create one, or ask your DM or GM for an
          invite link.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {memberships.map((m) => (
            <CampaignCard key={m.campaign.id} campaign={m.campaign} role={m.role} />
          ))}
        </div>
      )}
      {trashed.length > 0 && (
        <CampaignTrash
          campaigns={trashed.map((c) => ({
            id: c.id,
            name: c.name,
            kind: c.kind,
            deletedLabel: formatCompactDateTimeForUser(c.deletedAt!, prefs),
            purgeLabel: formatDateOnlyForUser(purgeDate(c.deletedAt!), prefs),
          }))}
        />
      )}
    </div>
  );
}
