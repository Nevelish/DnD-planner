import type { SessionFormat } from "@prisma/client";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ProposeSessionDialog } from "@/features/sessions/components/propose-session-dialog";
import type { BookedSession } from "@/features/sessions/doubleBooking";
import { proposalDefaults } from "@/features/sessions/proposalDefaults";
import { formatSessionDateTimeForUser, type DateTimePrefs } from "@/lib/sessionDateFormat";

export function DraftProposalCard({
  campaignId,
  proposal,
  prefs,
  booked,
}: {
  campaignId: string;
  proposal: {
    id: string;
    title: string | null;
    startsAt: Date;
    durationMinutes: number | null;
    format: SessionFormat | null;
    location: string | null;
    description: string | null;
  };
  prefs: DateTimePrefs;
  /** The DM's own upcoming sessions, to warn about double booking. */
  booked?: BookedSession[];
}) {
  return (
    <Card className="border-dashed">
      <CardHeader>
        <CardTitle>Draft session ready</CardTitle>
        <CardDescription>
          Your recurring schedule suggests{" "}
          {formatSessionDateTimeForUser(proposal.startsAt, prefs)}. Review and send it to
          the party.
        </CardDescription>
      </CardHeader>
      <CardContent className="pb-6">
        <ProposeSessionDialog
          campaignId={campaignId}
          proposalId={proposal.id}
          mode="publish"
          defaultValues={proposalDefaults(proposal)}
          booked={booked}
          trigger={<button className="inline-flex min-h-10 items-center text-sm font-medium underline underline-offset-2 sm:min-h-0">Review &amp; propose</button>}
        />
      </CardContent>
    </Card>
  );
}
