import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { requireMembershipForPage } from "@/lib/permissions";
import { completePastSessions } from "@/features/sessions/completeSessions";
import { campaignStats, formatHours, yearInReview } from "@/features/campaigns/stats";
import { formatDateOnlyForUser, getDateTimePrefs, type DateTimePrefs } from "@/lib/sessionDateFormat";
import { discordBotConfig } from "@/features/discord/api";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PostYearButton } from "@/features/campaigns/components/post-year-button";
import { campaignTerms } from "@/features/campaigns/terms";

const list = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** The campaign in numbers: everyone in it can see these. */
export default async function StatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ campaignId: string }>;
  searchParams: Promise<{ year?: string }>;
}) {
  const { campaignId } = await params;
  const { userId, membership } = await requireMembershipForPage(campaignId);
  const { gm } = await campaignTerms(campaignId);
  await completePastSessions([campaignId]);
  const prefs = await getDateTimePrefs(userId);
  const stats = await campaignStats(campaignId, prefs.timeZone);

  if (stats.sessions === 0) {
    return (
      <p className="text-muted-foreground">
        No sessions played yet. Stats show up here after the first one.
      </p>
    );
  }

  const wanted = Number((await searchParams).year);
  const year = stats.years.includes(wanted) ? wanted : stats.years[0];
  const [review, campaign] = await Promise.all([
    yearInReview(campaignId, year, prefs.timeZone),
    prisma.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { discordChannelId: true } }),
  ]);
  const canPost = membership.role === "DM" && !!campaign.discordChannelId && !!discordBotConfig();
  const date = (d: Date) => formatDateOnlyForUser(d, prefs);
  const players = [...stats.players].sort((a, b) => b.sessions - a.sessions || b.bestStreak - a.bestStreak);

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>At the table</CardTitle>
          <CardDescription>
            Since {date(stats.first!)}. Played sessions only; someone counts as there if the {gm} ticked them as
            there, or, until the {gm} does, if they said &ldquo;I&apos;m in&rdquo;.
          </CardDescription>
        </CardHeader>
        <CardContent className="pb-6">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Campaign totals">
            <Tile label="Sessions played" value={String(stats.sessions)} />
            <Tile label="At the table" value={formatHours(stats.minutes)} />
            <Tile label="Average session" value={formatHours(stats.averageMinutes!)} />
            <Tile
              label="Usually"
              value={stats.usualDay ? `${stats.usualDay}s` : "—"}
              note={stats.averageGapDays ? `About every ${stats.averageGapDays} ${stats.averageGapDays === 1 ? "day" : "days"}` : undefined}
            />
            <Tile
              label="Longest session"
              value={formatHours(stats.longest!.minutes)}
              note={`${stats.longest!.title ? `${stats.longest!.title}, ` : ""}${date(stats.longest!.startsAt)}`}
              href={`/campaigns/${campaignId}/sessions/${stats.longest!.id}`}
            />
            <Tile
              label="Recaps written"
              value={`${stats.recaps} of ${stats.sessions}`}
              note={stats.topRecapWriter ? `Most by ${stats.topRecapWriter.name}` : undefined}
            />
            <Tile label="Cancelled" value={String(stats.cancelled)} />
            <Tile
              label="In the story"
              value={stats.story ? stats.story.to : "—"}
              note={stats.story && stats.story.from !== stats.story.to ? `Since ${stats.story.from}` : undefined}
            />
          </dl>
        </CardContent>
      </Card>

      {players.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Players</CardTitle>
            <CardDescription>A streak is played sessions in a row they were at.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto pb-6">
            <table className="w-full text-sm" aria-label="Players">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="pb-2 font-medium">Player</th>
                  <th className="pb-2 text-right font-medium">Sessions</th>
                  <th className="pb-2 text-right font-medium">Best streak</th>
                  <th className="pb-2 text-right font-medium">Current streak</th>
                </tr>
              </thead>
              <tbody>
                {players.map((p) => (
                  <tr key={p.memberId} className="border-t">
                    <td className="py-2">{p.name}</td>
                    <td className="py-2 text-right tabular-nums">
                      {p.sessions}
                      <span className="text-muted-foreground"> / {p.eligible}</span>
                    </td>
                    <td className="py-2 text-right tabular-nums">{p.bestStreak}</td>
                    <td className="py-2 text-right tabular-nums">{p.currentStreak}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <Card aria-label="Year in review" role="region">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{year} in review</CardTitle>
            {canPost && <PostYearButton campaignId={campaignId} year={year} />}
          </div>
          {stats.years.length > 1 && (
            <nav aria-label="Years" className="flex flex-wrap gap-1 pt-1">
              {stats.years.map((y) => (
                <Link
                  key={y}
                  href={`/campaigns/${campaignId}/stats?year=${y}`}
                  aria-current={y === year ? "page" : undefined}
                  className={cn(
                    "rounded-md border px-2 py-0.5 text-sm",
                    y === year ? "border-primary bg-primary/10 font-medium" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {y}
                </Link>
              ))}
            </nav>
          )}
        </CardHeader>
        <CardContent className="pb-6">
          <YearReview review={review} prefs={prefs} />
        </CardContent>
      </Card>
    </div>
  );
}

function Tile({ label, value, note, href }: { label: string; value: string; note?: string; href?: string }) {
  const body = (
    <>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-display text-xl font-semibold tabular-nums">{value}</dd>
      {note && <dd className="truncate text-xs text-muted-foreground">{note}</dd>}
    </>
  );
  return (
    <div className="min-w-0 rounded-md border p-3">
      {href ? (
        <Link href={href} className="block hover:underline">
          {body}
        </Link>
      ) : (
        body
      )}
    </div>
  );
}

function YearReview({ review, prefs }: { review: Awaited<ReturnType<typeof yearInReview>>; prefs: DateTimePrefs }) {
  const lines: [string, string][] = [
    ["Sessions", `${review.sessions}, ${formatHours(review.minutes)} at the table`],
    ["First and last", `${formatDateOnlyForUser(review.first!, prefs)} – ${formatDateOnlyForUser(review.last!, prefs)}`],
  ];
  if (review.longest && review.sessions > 1) {
    lines.push(["Longest session", `${review.longest.title ? `${review.longest.title}, ` : ""}${formatHours(review.longest.minutes)}`]);
  }
  if (review.busiestMonth) lines.push(["Busiest month", `${review.busiestMonth.month} (${review.busiestMonth.sessions} sessions)`]);
  if (review.mostSessions) lines.push(["Most sessions", `${list(review.mostSessions.names)} (${review.mostSessions.sessions})`]);
  if (review.everySession.length) lines.push(["Never missed one", list(review.everySession)]);
  if (review.newPlayers.length) lines.push(["New to the table", list(review.newPlayers)]);
  if (review.recaps) {
    lines.push([
      "Recaps written",
      `${review.recaps}${review.topRecapWriter ? `, most by ${review.topRecapWriter.name} (${review.topRecapWriter.recaps})` : ""}`,
    ]);
  }
  if (review.story) lines.push(["In the story", `${review.story.from} to ${review.story.to}`]);

  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
      {lines.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
