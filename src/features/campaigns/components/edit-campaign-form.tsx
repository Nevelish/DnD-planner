"use client";

import { toast } from "sonner";

import { updateCampaign } from "@/features/campaigns/actions/campaigns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { GameSystemSelect } from "@/features/campaigns/components/game-system-select";
import { useServerAction } from "@/hooks/use-server-action";

export function EditCampaignForm({
  campaignId,
  name,
  description,
  gameSystem,
}: {
  campaignId: string;
  name: string;
  description: string | null;
  gameSystem: string;
}) {
  const [isPending, run] = useServerAction();

  function handleSubmit(formData: FormData) {
    run(async () => {
      await updateCampaign(campaignId, formData);
      toast.success("Campaign updated.");
    });
  }

  return (
    <form action={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">Campaign name</Label>
        <Input id="name" name="name" defaultValue={name} required />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="description">Description</Label>
        <Textarea
          id="description"
          name="description"
          defaultValue={description ?? ""}
        />
      </div>
      <GameSystemSelect defaultValue={gameSystem} />
      <Button type="submit" disabled={isPending} className="w-fit">
        Save changes
      </Button>
    </form>
  );
}
