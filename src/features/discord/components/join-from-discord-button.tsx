"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { joinFromDiscord } from "@/features/discord/actions/discord";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/hooks/use-server-action";

export function JoinFromDiscordButton({ token, label }: { token: string; label: string }) {
  const router = useRouter();
  const [isPending, run] = useServerAction();

  function handleClick() {
    run(async () => {
      const { url, saved } = await joinFromDiscord(token);
      toast.success(
        saved
          ? "Done! Next time, the buttons in Discord just work."
          : url.includes("/polls/")
            ? "You're in! Vote here, or with the Vote button in Discord."
            : "You're in. Answer on the session page.",
      );
      router.push(url);
    });
  }

  return (
    <Button className="w-full" disabled={isPending} onClick={handleClick}>
      {isPending ? "Saving…" : label}
    </Button>
  );
}
