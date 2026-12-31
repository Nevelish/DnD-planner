import Link from "next/link";
import { ScrollTextIcon } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requireMembershipForPage } from "@/lib/permissions";
import { completePastSessions } from "@/features/sessions/completeSessions";
import {
  formatDateOnlyForUser,
  formatSessionDateTimeForUser,
  getDateTimePrefs,
} from "@/lib/sessionDateFormat";
import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProposeSessionDialog } from "@/features/sessions/components/propose-session-dialog";
import { CreatePollDialog } from "@/features/polls/components/create-poll-dialog";
import { OpenPollCard } from "@/features/polls/components/open-poll-card";
import { getOpenPolls } from "@/features/polls/openPolls";
import { getLastSessionPlace } from "@/features/sessions/lastPlace";
import { SESSION_FORMAT_LABELS } from "@/features/sessions/place";
import { loadCampaignAway, toAwayRanges } from "@/features/calendar/away";
import { bookedSessionsOf } from "@/features/sessions/doubleBooking";
import { usualStartTime } from "@/features/polls/dateSuggestions";
import { sessionsWhere } from "@/lib/access";

const statusVariant = {
  DRAFT: "secondary",
  PROPOSED: "secondary",
  CONFIRMED: "success",
  CANCELLED: "destructive",
  COMPLETED: "outline",
} as const;

export default async function SessionsPage({
  params,
}: {
  params: Promise<{ campaignId: string }>;
}) {
  const { campaignId } = await params;
  const { userId, membership } = await requireMembershipForPage(campaignId);
  const isDM = membership.role === "DM";

  await completePastSessions([campaignId]);

  const [proposals, prefs, { polls, playerCount }, lastPlace, away] = await Promise.all([
    prisma.sessionProposal.findMany({
      where: { campaignId, ...sessionsWhere(membership) },
      orderBy: { startsAt: "desc" },
    }),
    getDateTimePrefs(userId),
    getOpenPolls(campaignId),
    isDM ? getLastSessionPlace(campaignId) : undefined,
    isDM ? loadCampaignAway(campaignId).then(toAwayRanges) : [],
  ]);
  // The DM's own upcoming sessions, to warn about double booking.
  const booked = isDM ? await bookedSessionsOf(userId, prefs) : [];
  const startTime = isDM ? await usualStartTime(campaignId) : "19:00";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Sessions</h2>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href={`/campaigns/${campaignId}/log`}>
              <ScrollTextIcon /> Campaign log
            </Link>
          </Button>
          {isDM && (
            <>
              <CreatePollDialog campaignId={campaignId} away={away} booked={booked} defaultStartTime={startTime} />
              <ProposeSessionDialog campaignId={campaignId} mode="create" defaultValues={lastPlace} away={away} booked={booked} />
            </>
          )}
        </div>
      </div>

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

      {proposals.length === 0 ? (
        <p className="text-muted-foreground">No sessions yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {proposals.map((p) => (
            <Link key={p.id} href={`/campaigns/${campaignId}/sessions/${p.id}`}>
              <Card className="py-4 transition-colors hover:border-primary/50">
                <CardHeader className="flex-row items-center justify-between gap-2 px-4 pt-0">
                  <div>
                    <CardTitle className="text-base">
                      {p.title || formatDateOnlyForUser(p.startsAt, prefs)}
                    </CardTitle>
                    <CardDescription>
                      {formatSessionDateTimeForUser(p.startsAt, prefs)}
                      {p.format ? ` · ${SESSION_FORMAT_LABELS[p.format]}` : ""}
                      {p.recap ? " · Recap" : ""}
                    </CardDescription>
                  </div>
                  <Badge variant={statusVariant[p.status]}>{p.status}</Badge>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
