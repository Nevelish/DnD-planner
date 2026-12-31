import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { cn } from "@/lib/utils";
import { PUBLIC_USER_SELECT } from "@/lib/publicUser";
import { requireMembershipForPage } from "@/lib/permissions";
import { ensureUpcomingProposals } from "@/features/sessions/recurring";
import { completePastSessions } from "@/features/sessions/completeSessions";
import { getDateTimePrefs } from "@/lib/sessionDateFormat";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { NextSessionCard } from "@/features/sessions/components/next-session-card";
import { DraftProposalCard } from "@/features/sessions/components/draft-proposal-card";
import { OpenPollCard } from "@/features/polls/components/open-poll-card";
import { getOpenPolls } from "@/features/polls/openPolls";
import { getLastSessionPlace } from "@/features/sessions/lastPlace";
import { PreviouslyOnCard } from "@/features/sessions/components/previously-on-card";
import { bookedSessionsOf, clashesForPage } from "@/features/sessions/doubleBooking";
import { loadOneShots } from "@/features/one-shots/board";
import { MarkdownRenderer } from "@/components/markdown/markdown-renderer";
import { SeatsCard } from "@/features/one-shots/components/seats-card";
import { openRequestCount } from "@/features/requests/requests";

export default async function CampaignOverviewPage({
  params,
}: {
  params: Promise<{ campaignId: string }>;
}) {
  const { campaignId } = await params;
  const { userId, membership } = await requireMembershipForPage(campaignId);
  const isDM = membership.role === "DM";

  await Promise.all([
    isDM ? ensureUpcomingProposals(campaignId) : undefined,
    completePastSessions([campaignId]),
  ]);

  const [campaign, memberCount, nextProposal, draftProposal, prefs, { polls, playerCount }, lastPlace, lastRecap] = await Promise.all([
    prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } }),
    prisma.campaignMember.count({ where: { campaignId } }),
    prisma.sessionProposal.findFirst({
      where: {
        campaignId,
        status: { in: ["PROPOSED", "CONFIRMED"] },
        startsAt: { gte: new Date() },
      },
      orderBy: { startsAt: "asc" },
      include: { rsvps: { include: { member: { include: { user: { select: PUBLIC_USER_SELECT } } } } } },
    }),
    isDM
      ? prisma.sessionProposal.findFirst({
          where: { campaignId, status: "DRAFT" },
          orderBy: { startsAt: "asc" },
        })
      : Promise.resolve(null),
    getDateTimePrefs(userId),
    getOpenPolls(campaignId),
    isDM ? getLastSessionPlace(campaignId) : undefined,
    prisma.sessionProposal.findFirst({
      where: { campaignId, status: "COMPLETED", recap: { not: null } },
      orderBy: { startsAt: "desc" },
      select: { id: true, title: true, startsAt: true, recap: true, inWorldDate: true },
    }),
  ]);

  const waitingRequests = isDM ? await openRequestCount(campaignId) : 0;
  const oneShot = campaign.kind === "ONE_SHOT" ? (await loadOneShots(userId, { ids: [campaignId] }))[0] : undefined;

  // Other sessions at the same time this player is already booked for.
  const clashes = nextProposal && !isDM ? await clashesForPage(userId, nextProposal.id, prefs) : [];
  // The DM's own upcoming sessions, to warn about double booking.
  const booked = isDM ? await bookedSessionsOf(userId, prefs) : [];

  return (
    <div className="flex flex-col gap-6">
      {/* On phones a campaign's About and At a glance go last: the next session
          and what happened last time are what people open it for. A one-shot's
          seats (with the sign-up buttons) stay first. */}
      <div className={cn("grid gap-6 md:grid-cols-3", !oneShot && "max-md:order-last")}>
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle>About</CardTitle>
          </CardHeader>
          <CardContent className="pb-6">
            {oneShot && campaign.description ? (
              <MarkdownRenderer content={campaign.description} />
            ) : (
              <CardDescription className="whitespace-pre-wrap text-foreground">
                {campaign.description || "No description yet."}
              </CardDescription>
            )}
            {campaign.characterNote && (
              <p className="mt-4 text-sm">
                <span className="font-medium">Characters:</span> {campaign.characterNote}
              </p>
            )}
          </CardContent>
        </Card>
        {oneShot ? (
          <SeatsCard oneShot={oneShot} />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>At a glance</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 pb-6 text-sm">
              <p className="text-muted-foreground">
                {memberCount} {memberCount === 1 ? "member" : "members"}
              </p>
              <Button asChild variant="outline" size="sm">
                <Link href={`/campaigns/${campaignId}/members`}>
                  View members
                </Link>
              </Button>
            </CardContent>
          </Card>
        )}
      </div>

      {waitingRequests > 0 && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm">
            <p>
              <span className="font-medium">
                {waitingRequests === 1 ? "1 player request is" : `${waitingRequests} player requests are`} waiting
              </span>{" "}
              for you: downtime or questions.
            </p>
            <Button asChild size="sm">
              <Link href={`/campaigns/${campaignId}/requests`}>See requests</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {draftProposal && (
        <DraftProposalCard campaignId={campaignId} proposal={draftProposal} prefs={prefs} booked={booked} />
      )}

      {polls.map((poll) => (
        <OpenPollCard
          key={poll.id}
          campaignId={campaignId}
          poll={poll}
          isDM={isDM}
          currentMemberId={membership.id}
          playerCount={playerCount}
        />
      ))}

      <NextSessionCard
        campaignId={campaignId}
        proposal={nextProposal}
        isDM={isDM}
        currentMemberId={membership.id}
        prefs={prefs}
        lastPlace={lastPlace}
        clashes={clashes}
        booked={booked}
        foundryUrl={campaign.foundryUrl}
        oneShot={!!oneShot}
      />

      {lastRecap?.recap && (
        <PreviouslyOnCard
          campaignId={campaignId}
          session={{ ...lastRecap, recap: lastRecap.recap }}
          prefs={prefs}
        />
      )}
    </div>
  );
}
