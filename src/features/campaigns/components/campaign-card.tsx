import Link from "next/link";
import type { Campaign, CampaignRole } from "@prisma/client";

import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { termsFor } from "@/features/campaigns/gameSystem";

export function CampaignCard({
  campaign,
  role,
}: {
  campaign: Campaign;
  role: CampaignRole;
}) {
  return (
    <Link href={`/campaigns/${campaign.id}`}>
      <Card className="h-full pb-6 transition-colors hover:border-primary/50">
        <CardHeader>
          <div className="flex items-start justify-between gap-2">
            <CardTitle className="text-base">{campaign.name}</CardTitle>
            <Badge variant={role === "DM" ? "default" : "secondary"}>
              {role === "DM" ? termsFor(campaign.gameSystem).gm : "Player"}
            </Badge>
          </div>
          {campaign.description && (
            <CardDescription className="line-clamp-2">
              {campaign.description}
            </CardDescription>
          )}
        </CardHeader>
      </Card>
    </Link>
  );
}
