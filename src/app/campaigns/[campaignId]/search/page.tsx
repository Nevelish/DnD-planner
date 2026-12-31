import Link from "next/link";

import { requireMembershipForPage } from "@/lib/permissions";
import { getDateTimePrefs } from "@/lib/sessionDateFormat";
import { searchCampaign, type SearchHit } from "@/features/campaigns/search";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { campaignTerms } from "@/features/campaigns/terms";

function Results({ heading, hits }: { heading: string; hits: SearchHit[] }) {
  if (hits.length === 0) return null;
  return (
    <section className="flex flex-col gap-2" aria-label={heading}>
      <h2 className="text-sm font-semibold text-muted-foreground">
        {heading} ({hits.length})
      </h2>
      <ul className="flex flex-col divide-y rounded-lg border">
        {hits.map((hit) => (
          <li key={hit.id}>
            <Link href={hit.href} className="flex flex-col gap-0.5 px-4 py-3 hover:bg-accent">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium">{hit.title}</span>
                <span className="text-xs text-muted-foreground">{hit.where}</span>
              </span>
              {hit.snippet && (
                <span className="text-sm text-muted-foreground">
                  {hit.snippet.before}
                  {hit.snippet.match && (
                    <mark className="rounded-sm bg-amber-500/25 px-0.5 text-foreground">{hit.snippet.match}</mark>
                  )}
                  {hit.snippet.after}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Search across everything in the campaign this person can see. */
export default async function CampaignSearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ campaignId: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { campaignId } = await params;
  const { q = "" } = await searchParams;
  const { userId, membership } = await requireMembershipForPage(campaignId);
  const { gm } = await campaignTerms(campaignId);
  const isDM = membership.role === "DM";

  const results = await searchCampaign({
    campaignId,
    viewer: membership,
    query: q,
    prefs: await getDateTimePrefs(userId),
  });
  const total = results
    ? results.pages.length + results.recaps.length + results.sessions.length + results.characters.length
    : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Search</CardTitle>
        <CardDescription>
          {isDM
            ? `Your ${gm} notebook and session prep, the party notebook, recaps, sessions and characters.`
            : "Your notebook, the party notebook, recaps, sessions and characters."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6 pb-6">
        {!results && <p className="text-sm text-muted-foreground">Type what you&apos;re looking for in the search box above.</p>}
        {results && total === 0 && (
          <p className="text-sm text-muted-foreground">Nothing matches &ldquo;{results.q}&rdquo;.</p>
        )}
        {results && (
          <>
            <Results heading="Notebook pages" hits={results.pages} />
            <Results heading="Recaps" hits={results.recaps} />
            <Results heading="Sessions" hits={results.sessions} />
            <Results heading="Characters" hits={results.characters} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
