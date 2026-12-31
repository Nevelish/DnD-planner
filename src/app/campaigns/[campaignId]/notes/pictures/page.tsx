import { requireDMForPage } from "@/lib/permissions";
import { loadPictureInventory } from "@/features/notebooks/pictures";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PictureInventory } from "@/features/notebooks/components/picture-inventory";

/** The DM's overview of the campaign's notebook pictures, for tidying up. */
export default async function PicturesPage({ params }: { params: Promise<{ campaignId: string }> }) {
  const { campaignId } = await params;
  await requireDMForPage(campaignId);
  const inventory = await loadPictureInventory(campaignId);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pictures</CardTitle>
        <CardDescription>
          Every picture in your notebook and the party notebook, and the pages that use them.
          A deleted picture goes to the Trash for 30 days, then is deleted for good to free up the
          space. Pages that show it say it was removed until it&apos;s put back.
        </CardDescription>
      </CardHeader>
      <CardContent className="pb-6">
        <PictureInventory
          campaignId={campaignId}
          pictures={inventory.pictures}
          privateCount={inventory.private.count}
          privateBytes={inventory.private.bytes}
          trashBytes={inventory.trashBytes}
          usedBytes={inventory.usedBytes}
          limitBytes={inventory.limitBytes}
        />
      </CardContent>
    </Card>
  );
}
