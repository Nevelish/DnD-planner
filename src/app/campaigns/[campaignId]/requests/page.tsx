import { requireMembershipForPage } from "@/lib/permissions";
import { getDateTimePrefs } from "@/lib/sessionDateFormat";
import { loadRequests } from "@/features/requests/requests";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RequestForm } from "@/features/requests/components/request-form";
import { RequestItem, type RequestView } from "@/features/requests/components/request-item";
import { campaignTerms } from "@/features/campaigns/terms";

const DONE_SHOWN = 30;

/** Downtime and questions to the DM: players send them, the DM sees to them.
 * Each one is only ever shown to the player who sent it and the DM. */
export default async function RequestsPage({ params }: { params: Promise<{ campaignId: string }> }) {
  const { campaignId } = await params;
  const { userId, membership } = await requireMembershipForPage(campaignId);
  const { gm } = await campaignTerms(campaignId);
  const prefs = await getDateTimePrefs(userId);

  if (membership.role !== "DM") {
    const mine = await loadRequests({ campaignId, authorId: userId }, prefs, { createdAt: "desc" });
    return (
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Ask the {gm}</CardTitle>
            <CardDescription>
              Downtime between sessions, or a question about the world or your character. Only the {gm} sees it, and
              you&apos;re told when they answer.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <RequestForm campaignId={campaignId} />
          </CardContent>
        </Card>
        {mine.length > 0 && (
          <Section title="What you've sent" requests={mine} campaignId={campaignId} viewer="author" />
        )}
      </div>
    );
  }

  const all = await loadRequests({ campaignId }, prefs);
  const open = all.filter((r) => r.status === "OPEN");
  const saved = all.filter((r) => r.status === "NEXT_SESSION");
  const done = all
    .filter((r) => r.status === "RESOLVED")
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, DONE_SHOWN);

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted-foreground">
        Downtime and questions your players send you. Answer them here, or save them for the next session, where
        they show up next to your prep. Each player only sees their own.
      </p>
      {all.length === 0 && <p className="text-muted-foreground">Nothing yet.</p>}
      {open.length > 0 && <Section title={`Waiting for you (${open.length})`} requests={open} campaignId={campaignId} viewer="dm" />}
      {saved.length > 0 && <Section title="Saved for a session" requests={saved} campaignId={campaignId} viewer="dm" />}
      {done.length > 0 && <Section title="Done" requests={done} campaignId={campaignId} viewer="dm" />}
    </div>
  );
}

function Section({
  title,
  requests,
  campaignId,
  viewer,
}: {
  title: string;
  requests: RequestView[];
  campaignId: string;
  viewer: "dm" | "author";
}) {
  return (
    <section aria-label={title.replace(/ \(\d+\)$/, "")} className="flex flex-col gap-3">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
      <ul className="flex flex-col gap-3">
        {requests.map((r) => (
          <RequestItem key={r.id} campaignId={campaignId} request={r} viewer={viewer} />
        ))}
      </ul>
    </section>
  );
}
