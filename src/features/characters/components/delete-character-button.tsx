"use client";

import { toast } from "sonner";
import { Trash2Icon } from "lucide-react";

import { deleteCharacter } from "@/features/characters/actions/characters";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/hooks/use-server-action";

export function DeleteCharacterButton({
  campaignId,
  characterId,
}: {
  campaignId: string;
  characterId: string;
}) {
  const [isPending, startTransition] = useServerAction();

  return (
    <Button
      variant="ghost"
      size="icon"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          await deleteCharacter(campaignId, characterId);
          toast.success("Character removed.");
        })
      }
    >
      <Trash2Icon className="text-destructive" />
    </Button>
  );
}
