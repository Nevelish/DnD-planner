import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/permissions";
import { ensureUpcomingProposals } from "@/features/sessions/recurring";
import { completePastSessions } from "@/features/sessions/completeSessions";
import { loadOneShots } from "@/features/one-shots/board";
import {
  formatCompactDateTimeForUser,
  getDateTimePrefs,
  type DateTimePrefs,
} from "@/lib/sessionDateFormat";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { termsFor } from "@/features/campaigns/gameSystem";
import type { GameSystem } from "@prisma/client";

export default async function DashboardPage() {
  const userId = await requireUserId();

  const allMemberships = await prisma.campaignMember.findMany({
    where: { userId },
    select: { campaignId: true, role: true },
  });
  await Promise.all([
    ...allMemberships
      .filter((m) => m.role === "DM")
      .map((m) => ensureUpcomingProposals(m.campaignId)),
    completePastSessions(allMemberships.map((m) => m.campaignId)),
  ]);

  const prefs = await getDateTimePrefs(userId);

  const memberships = await prisma.campaignMember.findMany({
    where: { userId },
    include: {
      campaign: {
        include: {
          sessionProposals: {
            where: {
              status: { in: ["PROPOSED", "CONFIRMED"] },
              startsAt: { gte: new Date() },
            },
            orderBy: { startsAt: "asc" },
            take: 1,
          },
        },
      },
    },
    orderBy: { joinedAt: "asc" },
  });

  const campaigns = memberships.filter((m) => m.campaign.kind === "CAMPAIGN");
  const dmCampaigns = campaigns.filter((m) => m.role === "DM");
  const playerCampaigns = campaigns.filter((m) => m.role === "PLAYER");

  // Upcoming one-shots: the ones they're in or waiting for, and how many
  // others still have seats to claim.
  const oneShots = (await loadOneShots(userId))
    .filter((o) => o.upcoming)
    .sort((a, b) => a.session!.startsAt.getTime() - b.session!.startsAt.getTime());
  const myOneShots = oneShots.filter((o) => o.viewer !== "none");
  const openSeats = oneShots.filter((o) => o.viewer === "none" && !o.closedReason && o.seated.length < o.seats).length;

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
      <h1 className="mb-6 font-display text-2xl font-semibold tracking-tight">Dashboard</h1>

      {(myOneShots.length > 0 || openSeats > 0) && (
        <section aria-label="One-shots" className="mb-8 flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-medium text-muted-foreground">One-shots</h2>
            {openSeats > 0 && (
              <Link href="/one-shots" className="inline-flex min-h-10 items-center text-sm font-medium underline underline-offset-2 sm:min-h-0">
                {openSeats === 1 ? "1 one-shot has" : `${openSeats} one-shots have`} seats free
              </Link>
            )}
          </div>
          {myOneShots.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              {myOneShots.map((o) => (
                <Link key={o.id} href={o.viewer === "waiting" ? `/one-shots#${o.id}` : `/campaigns/${o.id}`}>
                  <Card className="h-full pb-6 transition-colors hover:border-primary/50">
                    <CardHeader>
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-base">{o.name}</CardTitle>
                        <Badge variant={o.viewer === "dm" ? "default" : o.viewer === "seated" ? "secondary" : "outline"}>
                          {o.viewer === "dm" ? "Running" : o.viewer === "seated" ? "Seated" : `Waitlist #${o.place}`}
                        </Badge>
                      </div>
                      <CardDescription>
                        {formatCompactDateTimeForUser(o.session!.startsAt, prefs)} · {o.seated.length}/{o.seats} seats
                      </CardDescription>
                    </CardHeader>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {campaigns.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Welcome!</CardTitle>
            <CardDescription>
              Create a campaign to run, or join one with an invite link from a
              friend.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <Button asChild>
              <Link href="/campaigns/new">Create a campaign</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-8">
          {dmCampaigns.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-sm font-medium text-muted-foreground">
                Campaigns you run
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                {dmCampaigns.map((m) => (
                  <DashboardCampaignCard key={m.campaign.id} membership={m} prefs={prefs} />
                ))}
              </div>
            </section>
          )}

          {playerCampaigns.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-sm font-medium text-muted-foreground">
                Campaigns you play in
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                {playerCampaigns.map((m) => (
                  <DashboardCampaignCard key={m.campaign.id} membership={m} prefs={prefs} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function DashboardCampaignCard({
  membership,
  prefs,
}: {
  membership: {
    role: "DM" | "PLAYER";
    campaign: {
      id: string;
      name: string;
      gameSystem: GameSystem;
      sessionProposals: { id: string; title: string | null; startsAt: Date }[];
    };
  };
  prefs: DateTimePrefs;
}) {
  const nextSession = membership.campaign.sessionProposals[0];
  return (
    <Link href={`/campaigns/${membership.campaign.id}`}>
      <Card className="h-full pb-6 transition-colors hover:border-primary/50">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">{membership.campaign.name}</CardTitle>
            <Badge variant={membership.role === "DM" ? "default" : "secondary"}>
              {membership.role === "DM" ? termsFor(membership.campaign.gameSystem).gm : "Player"}
            </Badge>
          </div>
          <CardDescription>
            {nextSession
              ? `Next: ${formatCompactDateTimeForUser(nextSession.startsAt, prefs)}`
              : "No upcoming session proposed"}
          </CardDescription>
        </CardHeader>
      </Card>
    </Link>
  );
}
