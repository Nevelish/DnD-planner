import Link from "next/link";

import { formatSessionDateTimeForUser, type DateTimePrefs } from "@/lib/sessionDateFormat";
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
import { ProposeSessionDialog } from "@/features/sessions/components/propose-session-dialog";
import { proposalDefaults } from "@/features/sessions/proposalDefaults";
import { ConfirmProposalButton } from "@/features/sessions/components/confirm-proposal-button";
import { CancelProposalButton } from "@/features/sessions/components/cancel-proposal-button";
import { SessionPlace } from "@/features/sessions/components/session-place";
import type { RsvpStatus, SessionFormat, SessionProposalStatus } from "@prisma/client";
import type { BookedSession, ClashView } from "@/features/sessions/doubleBooking";
import { FoundryJoin } from "@/features/sessions/components/foundry-join";

type Proposal = {
  id: string;
  title: string | null;
  startsAt: Date;
  durationMinutes: number | null;
  format: SessionFormat | null;
  location: string | null;
  description: string | null;
  status: SessionProposalStatus;
  rsvps: {
    id: string;
    status: RsvpStatus;
    cancellationReason: string | null;
    member: { id: string; user: { id: string; name: string | null; email: string | null } };
  }[];
} | null;

export function NextSessionCard({
  campaignId,
  proposal,
  currentMemberId,
  isDM,
  prefs,
  lastPlace,
  clashes,
  booked,
  foundryUrl,
  oneShot = false,
}: {
  campaignId: string;
  proposal: Proposal;
  currentMemberId: string;
  isDM: boolean;
  prefs: DateTimePrefs;
  /** Pre-fills the create dialog when there's no upcoming session. */
  lastPlace?: { format: SessionFormat | null; location: string | null };
  /** Other sessions at the same time this player is already booked for. */
  clashes?: ClashView[];
  /** The DM's own upcoming sessions, to warn about double booking. */
  booked?: BookedSession[];
  /** The campaign's Foundry address, for "Join on Foundry" on online sessions. */
  foundryUrl?: string | null;
  /** In a one-shot, a seat is the RSVP: the seats card has the buttons. */
  oneShot?: boolean;
}) {
  if (!proposal) {
    return (
      <Card>
        {/* Without the DM's button below, the header needs its own bottom padding. */}
        <CardHeader className={isDM ? undefined : "pb-6"}>
          <CardTitle>Next session</CardTitle>
          <CardDescription>
            {isDM
              ? "Nothing planned yet."
              : "Nothing planned yet. You'll be notified when a session is proposed."}
          </CardDescription>
        </CardHeader>
        {isDM && (
          <CardContent className="pb-6">
            <ProposeSessionDialog campaignId={campaignId} mode="create" defaultValues={lastPlace} booked={booked} />
          </CardContent>
        )}
      </Card>
    );
  }

  const myRsvp = proposal.rsvps.find((r) => r.member.id === currentMemberId);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle>{proposal.title || "Next session"}</CardTitle>
            <CardDescription>
              {formatSessionDateTimeForUser(proposal.startsAt, prefs)}
              {proposal.durationMinutes ? ` · ${proposal.durationMinutes} min` : ""}
            </CardDescription>
          </div>
          <CardAction>
            <Badge variant={proposal.status === "CONFIRMED" ? "success" : "secondary"}>
              {proposal.status === "CONFIRMED" ? "Confirmed" : "Proposed"}
            </Badge>
          </CardAction>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 pb-6">
        <SessionPlace
          format={proposal.format}
          location={proposal.location}
          description={proposal.description}
        />

        {foundryUrl && proposal.format !== "IN_PERSON" && <FoundryJoin campaignId={campaignId} url={foundryUrl} />}

        {!isDM && !oneShot && (
          <RsvpButtonGroup
            campaignId={campaignId}
            proposalId={proposal.id}
            currentStatus={myRsvp?.status ?? "PENDING"}
            clashes={clashes}
          />
        )}

        {isDM && (
          <div className="flex flex-wrap items-center gap-2">
            <ProposeSessionDialog
              campaignId={campaignId}
              proposalId={proposal.id}
              mode="edit"
              defaultValues={proposalDefaults(proposal)}
              booked={booked}
              trigger={
                <button className="inline-flex min-h-10 items-center text-sm font-medium underline underline-offset-2 sm:min-h-0">
                  Edit
                </button>
              }
            />
            <Link
              href={`/campaigns/${campaignId}/sessions/${proposal.id}#prep`}
              className="inline-flex min-h-10 items-center text-sm font-medium underline underline-offset-2 sm:min-h-0"
            >
              Prep
            </Link>
            {proposal.status !== "CONFIRMED" && (
              <ConfirmProposalButton campaignId={campaignId} proposalId={proposal.id} />
            )}
            <CancelProposalButton campaignId={campaignId} proposalId={proposal.id} />
          </div>
        )}

        <RsvpList rsvps={proposal.rsvps} />
      </CardContent>
    </Card>
  );
}
