"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImageUpIcon, Trash2Icon } from "lucide-react";

import { removeAvatar, uploadAvatar } from "@/lib/actions/avatar";
import type { AvatarUser } from "@/lib/avatar";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/ui/user-avatar";
import { errorMessage } from "@/lib/userError";
import { toSquareJpeg } from "@/lib/squareJpeg";

export function AvatarUploader({ user }: { user: AvatarUser }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [avatarUpdatedAt, setAvatarUpdatedAt] = useState(user.avatarUpdatedAt ?? null);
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
        formData.set("avatar", blob, "avatar.jpg");
        const result = await uploadAvatar(formData);
        setAvatarUpdatedAt(result.avatarUpdatedAt);
        toast.success("Profile picture updated.");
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
        await removeAvatar();
        setAvatarUpdatedAt(null);
        toast.success("Profile picture removed.");
        router.refresh();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <div className="flex items-center gap-4">
      <UserAvatar user={{ ...user, avatarUpdatedAt }} className="size-16 text-lg" />
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={isPending}
            onClick={() => inputRef.current?.click()}
          >
            <ImageUpIcon /> {avatarUpdatedAt ? "Change picture" : "Upload picture"}
          </Button>
          {avatarUpdatedAt && (
            <Button size="sm" variant="ghost" disabled={isPending} onClick={handleRemove}>
              <Trash2Icon /> Remove
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {isPending
            ? "Saving…"
            : avatarUpdatedAt
              ? "Shown next to your name in your campaigns."
              : user.image
                ? "Using your Discord picture. Upload one to use a different picture here."
                : "Optional. Shown next to your name in your campaigns."}
        </p>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          aria-label="Profile picture file"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </div>
    </div>
  );
}
