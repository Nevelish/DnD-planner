"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { deleteCampaign } from "@/features/campaigns/actions/campaigns";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm";
import { useServerAction } from "@/hooks/use-server-action";

export function DeleteCampaignButton({ campaignId }: { campaignId: string }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [isPending, run] = useServerAction();

  async function handleDelete() {
    const yes = await confirm({
      title: "Delete this campaign?",
      description:
        "It disappears for everyone in it at once, and goes to the Trash on your Campaigns page. You can put it back, as it was, for 30 days; after that it's deleted for good with its sessions, notes and roster.",
      confirmLabel: "Move to Trash",
      destructive: true,
    });
    if (!yes) return;
    run(async () => {
      await deleteCampaign(campaignId);
      toast.success("Campaign moved to the Trash.");
      router.push("/campaigns");
    });
  }

  return (
    <Button variant="destructive" className="w-fit" disabled={isPending} onClick={handleDelete}>
      {isPending ? "Deleting…" : "Delete campaign"}
    </Button>
  );
}
