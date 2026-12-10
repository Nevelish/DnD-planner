"use client";

import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImageUpIcon, Trash2Icon } from "lucide-react";

import { removeCharacterPortrait, uploadCharacterPortrait } from "@/lib/actions/characterPortrait";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/userError";
import { toSquareJpeg } from "@/lib/squareJpeg";

/** The player's buttons for their own character's picture. */
export function PortraitUploader({
  campaignId,
  characterId,
  uploaded,
  syncedFrom,
}: {
  campaignId: string;
  characterId: string;
  /** A picture the player uploaded is showing. */
  uploaded: boolean;
  /** Where the picture showing otherwise came from ("D&D Beyond"), if anywhere. */
  syncedFrom?: string;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();

  function handleFile(file: File | undefined) {
    if (!file) return;
    startTransition(async () => {
      let blob: Blob;
      try {
        blob = await toSquareJpeg(file);
      } catch {
        toast.error("Your browser couldn't open that picture. Try a JPEG or PNG.");
        return;
      }
      try {
        const formData = new FormData();
        formData.set("portrait", blob, "portrait.jpg");
        await uploadCharacterPortrait(campaignId, characterId, formData);
        toast.success("Character picture updated.");
        router.refresh();
      } catch (e) {
        toast.error(errorMessage(e));
      } finally {
        if (inputRef.current) inputRef.current.value = "";
      }
    });
  }

  function handleRemove() {
    startTransition(async () => {
      try {
        await removeCharacterPortrait(campaignId, characterId);
        toast.success("Character picture removed.");
        router.refresh();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={isPending}
          onClick={() => inputRef.current?.click()}
        >
          <ImageUpIcon /> {uploaded ? "Change picture" : "Upload picture"}
        </Button>
        {uploaded && (
          <Button size="sm" variant="ghost" disabled={isPending} onClick={handleRemove}>
            <Trash2Icon /> Remove picture
          </Button>
        )}
        {isPending && <span className="text-xs text-muted-foreground">Saving…</span>}
      </div>
      {!uploaded && syncedFrom && (
        <p className="text-xs text-muted-foreground">
          Using the picture from {syncedFrom}. Upload one to use a different picture.
        </p>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        aria-label="Character picture file"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
    </div>
  );
}
