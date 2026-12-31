import { requireMembershipForPage } from "@/lib/permissions";
import { getDateTimePrefs, formatCompactDateTimeForUser, formatDateOnlyForUser } from "@/lib/sessionDateFormat";
import { loadTrash, TRASH_DAYS, type TrashEntry } from "@/features/notebooks/trash";
import { campaignTerms } from "@/features/campaigns/terms";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TrashList, type TrashSection } from "@/features/notebooks/components/trash-list";
import { canEmptyTrashSection } from "@/lib/access";

/** Deleted notebook pages (and, for the DM, pictures), for 30 days. */
export default async function TrashPage({ params }: { params: Promise<{ campaignId: string }> }) {
  const { campaignId } = await params;
  const { userId, membership } = await requireMembershipForPage(campaignId);
  const isDM = membership.role === "DM";
  const [{ gm }, prefs, trash] = await Promise.all([
    campaignTerms(campaignId),
    getDateTimePrefs(userId),
    loadTrash(campaignId, membership),
  ]);

  const withDates = (entries: TrashEntry[]) =>
    entries.map((e) => ({
      ...e,
      deletedLabel: formatCompactDateTimeForUser(new Date(e.deletedAt), prefs),
      purgeLabel: formatDateOnlyForUser(new Date(e.purgeAt), prefs),
    }));

  const sections: TrashSection[] = [
    {
      key: "mine",
      title: isDM ? `${gm} notebook` : "My notebook",
      entries: withDates(trash.mine),
      canEmpty: true,
    },
    { key: "party", title: "Party notebook", entries: withDates(trash.party), canEmpty: canEmptyTrashSection(membership, "party") },
    ...(isDM
      ? [{ key: "pictures" as const, title: "Pictures", entries: withDates(trash.pictures), canEmpty: true }]
      : []),
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Trash</CardTitle>
        <CardDescription>
          Deleted pages{isDM ? " and pictures" : ""} stay here for {TRASH_DAYS} days, then they&apos;re deleted for
          good. Put one back and links to it work again.{" "}
          {isDM
            ? "Players only see the party notebook's Trash, never yours."
            : `Your notebook's Trash is only yours, like the notebook; the ${gm} can't see it.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="pb-6">
        <TrashList campaignId={campaignId} sections={sections} />
      </CardContent>
    </Card>
  );
}
