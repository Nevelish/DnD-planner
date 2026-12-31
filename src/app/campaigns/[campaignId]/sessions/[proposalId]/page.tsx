import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { PUBLIC_USER_SELECT } from "@/lib/publicUser";
import { requireMembershipForPage } from "@/lib/permissions";
import { completePastSessions } from "@/features/sessions/completeSessions";
import { formatSessionDateTimeForUser, getDateTimePrefs } from "@/lib/sessionDateFormat";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RsvpButtonGroup } from "@/features/sessions/components/rsvp-button-group";
import { RsvpList } from "@/features/sessions/components/rsvp-list";
import { loadRequests } from "@/features/requests/requests";
import { RequestItem } from "@/features/requests/components/request-item";
import { ProposeSessionDialog } from "@/features/sessions/components/propose-session-dialog";
import { proposalDefaults } from "@/features/sessions/proposalDefaults";
import { ConfirmProposalButton } from "@/features/sessions/components/confirm-proposal-button";
import { CancelProposalButton } from "@/features/sessions/components/cancel-proposal-button";
import { SessionPlace } from "@/features/sessions/components/session-place";
import { RecapSection } from "@/features/sessions/components/recap-section";
import { SessionPrepSection } from "@/features/sessions/components/session-prep-section";
import { groupDay, loadCampaignAway, toAwayRanges } from "@/features/calendar/away";
import { awayOn } from "@/features/calendar/awayDays";
import { bookedSessionsOf, clashesForPage } from "@/features/sessions/doubleBooking";
import { FoundryJoin } from "@/features/sessions/components/foundry-join";
import { InWorldDate } from "@/features/sessions/components/in-world-date";
import { WhoCame, type WhoCamePlayer } from "@/features/sessions/components/who-came";
import { canSeeSession, canSetInWorldDate } from "@/lib/access";

const ANSWER = { YES: "Going", MAYBE: "Maybe", NO: "Can't make it", PENDING: "No answer" } as const;
// Matches the fallback used everywhere else a session has no length.
const DEFAULT_MINUTES = 180;

const statusVariant = {
  DRAFT: "secondary",
  PROPOSED: "secondary",
  CONFIRMED: "success",
  CANCELLED: "destructive",
  COMPLETED: "outline",
} as const;

export default async function SessionDetailPage({
  params,
}: {
  params: Promise<{ campaignId: string; proposalId: string }>;
}) {
  const { campaignId, proposalId } = await params;
  const { userId, membership } = await requireMembershipForPage(campaignId);
  const isDM = membership.role === "DM";

  await completePastSessions([campaignId]);

  const [proposal, prefs, prep, linkablePages] = await Promise.all([
    prisma.sessionProposal.findUnique({
      where: { id: proposalId, campaignId },
      include: {
        rsvps: { include: { member: { include: { user: { select: PUBLIC_USER_SELECT } } } } },
        recapAuthor: { select: { name: true, email: true } },
        campaign: { select: { foundryUrl: true, kind: true } },
      },
    }),
    getDateTimePrefs(userId),
    // DM-only, and loaded on its own so it can never ride along with the
    // session data that players get.
    isDM
      ? prisma.notebookPage.findFirst({
          where: { sessionProposalId: proposalId, campaignId, kind: "DM", ownerId: null },
          select: { id: true, content: true, updatedAt: true },
        })
      : Promise.resolve(null),
    // Notebook titles, so [[links]] in the prep resolve. Also DM-only.
    isDM
      ? prisma.notebookPage.findMany({
          // The DM notebook only: players' and party pages are never link targets here.
          where: { campaignId, kind: "DM", ownerId: null, sessionProposalId: null },
          select: { id: true, title: true },
          orderBy: { updatedAt: "desc" },
        })
      : Promise.resolve([]),
  ]);
  // A draft is the DM's alone: for a player it doesn't exist, even by its address.
  if (!proposal || !canSeeSession(membership, proposal)) notFound();

  // DM-only: downtime and questions saved for this session.
  const requests = isDM ? await loadRequests({ campaignId, sessionProposalId: proposalId }, prefs) : [];

  // The in-world date of the last session before this one, as a hint when dating this one.
  const previousInWorld = await prisma.sessionProposal.findFirst({
    where: {
      campaignId,
      startsAt: { lt: proposal.startsAt },
      inWorldDate: { not: null },
      status: isDM ? { not: "CANCELLED" } : { in: ["PROPOSED", "CONFIRMED", "COMPLETED"] },
    },
    orderBy: { startsAt: "desc" },
    select: { inWorldDate: true },
  });

  const myRsvp = proposal.rsvps.find((r) => r.member.id === membership.id);
  const me = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { name: true, email: true },
  });
  const currentUserName = me.name ?? me.email ?? "you";
  const isActive = proposal.status === "PROPOSED" || proposal.status === "CONFIRMED";
  // Who's away on the day, for upcoming sessions (and the DM's edit dialog).
  const away = isActive ? await loadCampaignAway(campaignId) : [];
  // Other sessions at the same time this player is already booked for.
  const clashes = !isDM && isActive ? await clashesForPage(userId, proposal.id, prefs) : [];
  const booked = isDM && isActive ? await bookedSessionsOf(userId, prefs) : [];
  // DM only, once the session has started: the players to tick off as there.
  const started = proposal.status === "COMPLETED" || (isActive && proposal.startsAt <= new Date());
  const whoCame = isDM && started ? await whoCameList(campaignId, proposal) : null;
  const awayThatDay = Object.fromEntries(
    awayOn(away, groupDay(proposal.startsAt)).map((a) => [a.userId, a.note]),
  );

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-2">
            <div>
              <CardTitle>{proposal.title || "Session"}</CardTitle>
              <CardDescription>
                {formatSessionDateTimeForUser(proposal.startsAt, prefs)}
                {proposal.durationMinutes ? ` · ${proposal.durationMinutes} min` : ""}
              </CardDescription>
            </div>
            <CardAction>
              <Badge variant={statusVariant[proposal.status]}>{proposal.status}</Badge>
            </CardAction>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 pb-6">
          {/* The DM can date any session; players can once it's been played, as with recaps. */}
          <InWorldDate
            campaignId={campaignId}
            proposalId={proposal.id}
            initialValue={proposal.inWorldDate}
            previous={previousInWorld?.inWorldDate ?? null}
            canEdit={canSetInWorldDate(membership, proposal)}
          />
          <SessionPlace
            format={proposal.format}
            location={proposal.location}
            description={proposal.description}
          />

          {isActive && proposal.campaign.foundryUrl && proposal.format !== "IN_PERSON" && (
            <FoundryJoin campaignId={campaignId} url={proposal.campaign.foundryUrl} />
          )}

          {proposal.status === "CANCELLED" && proposal.cancelReason && (
            <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
              Cancelled: &ldquo;{proposal.cancelReason}&rdquo;
            </p>
          )}

          {!isDM && isActive && proposal.campaign.kind !== "ONE_SHOT" && (
            <RsvpButtonGroup
              campaignId={campaignId}
              proposalId={proposal.id}
              currentStatus={myRsvp?.status ?? "PENDING"}
              clashes={clashes}
            />
          )}

          {isDM && isActive && (
            <div className="flex flex-wrap gap-2">
              <ProposeSessionDialog
                campaignId={campaignId}
                proposalId={proposal.id}
                mode="edit"
                defaultValues={proposalDefaults(proposal)}
                away={toAwayRanges(away)}
                booked={booked}
                trigger={
                  <button className="inline-flex min-h-10 items-center text-sm font-medium underline underline-offset-2 sm:min-h-0">
                    Edit
                  </button>
                }
              />
              {proposal.status !== "CONFIRMED" && (
                <ConfirmProposalButton campaignId={campaignId} proposalId={proposal.id} />
              )}
              <CancelProposalButton campaignId={campaignId} proposalId={proposal.id} />
            </div>
          )}

          <RsvpList rsvps={proposal.rsvps} away={awayThatDay} />
        </CardContent>
      </Card>

      {whoCame && (
        <Card id="who-came" className="scroll-mt-20">
          <CardHeader>
            <CardTitle>Who came?</CardTitle>
            <CardDescription>
              Tick who was actually there. Only you see this; the attendance overview and stats go by it.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <WhoCame campaignId={campaignId} proposalId={proposal.id} {...whoCame} />
          </CardContent>
        </Card>
      )}

      {isDM && (prep || proposal.status !== "CANCELLED") && (
        <Card id="prep" className="scroll-mt-20">
          <CardHeader>
            <CardTitle>Prep</CardTitle>
            <CardDescription>Only you can see this.</CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <SessionPrepSection
              campaignId={campaignId}
              proposalId={proposal.id}
              initialPrep={prep && { ...prep, updatedAt: prep.updatedAt.toISOString() }}
              linkablePages={linkablePages}
            />
          </CardContent>
        </Card>
      )}

      {requests.length > 0 && (
        <Card id="requests" className="scroll-mt-20">
          <CardHeader>
            <CardTitle>Downtime and questions</CardTitle>
            <CardDescription>
              What players asked you to pick up at this session. Only you see these, and each player sees their own.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <ul className="flex flex-col gap-3">
              {requests.map((r) => (
                <RequestItem key={r.id} campaignId={campaignId} request={r} viewer="dm" />
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {proposal.status === "COMPLETED" && (
        <Card>
          <CardHeader>
            <CardTitle>Recap</CardTitle>
            <CardDescription>What happened this session, for the campaign log.</CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <RecapSection
              campaignId={campaignId}
              proposalId={proposal.id}
              initialContent={proposal.recap}
              initialUpdatedAt={proposal.recapUpdatedAt?.toISOString() ?? null}
              initialAuthorName={proposal.recapAuthor?.name ?? proposal.recapAuthor?.email ?? null}
              currentUserName={currentUserName}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** The players who could have been at a session (in the campaign by the
 * time it ended, or already answered or ticked), and who's ticked so far:
 * the DM's own list once saved, else whoever said "I'm in". */
async function whoCameList(
  campaignId: string,
  session: {
    id: string;
    startsAt: Date;
    durationMinutes: number | null;
    attendanceTakenAt: Date | null;
    rsvps: { memberId: string; status: keyof typeof ANSWER }[];
  },
): Promise<{ players: WhoCamePlayer[]; initialTicked: string[]; taken: boolean }> {
  const [members, attended] = await Promise.all([
    prisma.campaignMember.findMany({
      where: { campaignId, role: "PLAYER" },
      orderBy: { joinedAt: "asc" },
      select: { id: true, joinedAt: true, user: { select: PUBLIC_USER_SELECT } },
    }),
    prisma.sessionAttendance.findMany({ where: { sessionProposalId: session.id }, select: { memberId: true } }),
  ]);
  const ended = new Date(session.startsAt.getTime() + (session.durationMinutes ?? DEFAULT_MINUTES) * 60_000);
  const answers = new Map(session.rsvps.map((r) => [r.memberId, r.status]));
  const ticked = new Set(attended.map((a) => a.memberId));
  const taken = !!session.attendanceTakenAt;
  const players = members
    .filter((m) => m.joinedAt <= ended || answers.has(m.id) || ticked.has(m.id))
    .map((m) => ({
      memberId: m.id,
      name: m.user.name ?? m.user.email ?? "Someone",
      user: m.user,
      answer: ANSWER[answers.get(m.id) ?? "PENDING"],
    }));
  return {
    players,
    initialTicked: taken
      ? [...ticked]
      : players.filter((p) => answers.get(p.memberId) === "YES").map((p) => p.memberId),
    taken,
  };
}
