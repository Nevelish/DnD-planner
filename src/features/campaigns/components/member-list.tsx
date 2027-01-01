"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserMinusIcon } from "lucide-react";

import { removeMember, leaveCampaign } from "@/features/campaigns/actions/campaigns";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/ui/user-avatar";
import type { AvatarUser } from "@/lib/avatar";
import { useGameTerms } from "@/features/campaigns/components/game-terms";
import { useServerAction } from "@/hooks/use-server-action";
import { useConfirm } from "@/components/confirm";

type MemberRow = {
  id: string;
  role: "DM" | "PLAYER";
  user: AvatarUser & { id: string; name: string | null; email: string | null };
};

export function MemberList({
  campaignId,
  members,
  currentUserId,
  isDM,
}: {
  campaignId: string;
  members: MemberRow[];
  currentUserId: string;
  isDM: boolean;
}) {
  const router = useRouter();
  const { gm } = useGameTerms();
  const [isPending, run] = useServerAction();
  const confirm = useConfirm();

  async function handleRemove(memberId: string, name: string) {
    const yes = await confirm({
      title: `Remove ${name} from the campaign?`,
      description: "They won't be able to rejoin until you allow them back.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!yes) return;
    run(async () => {
      await removeMember(campaignId, memberId);
      toast.success("Member removed.");
    });
  }

  function handleLeave() {
    run(async () => {
      await leaveCampaign(campaignId);
      toast.success("You left the campaign.");
      router.push("/campaigns");
    });
  }

  return (
    <ul className="flex flex-col divide-y rounded-lg border">
      {members.map((member) => {
        const isSelf = member.user.id === currentUserId;
        return (
          <li
            key={member.id}
            className="flex items-center justify-between gap-3 px-4 py-3"
          >
            <div className="flex min-w-0 items-center gap-3">
              <UserAvatar user={member.user} className="size-9" />
              <div className="flex min-w-0 flex-col">
                <span className="text-sm font-medium">
                  {member.user.name ?? member.user.email}
                  {isSelf && (
                    <span className="ml-1.5 text-xs text-muted-foreground">
                      (you)
                    </span>
                  )}
                </span>
                {member.user.email && member.user.name && (
                  <span className="truncate text-xs text-muted-foreground">
                    {member.user.email}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={member.role === "DM" ? "default" : "secondary"}>
                {member.role === "DM" ? gm : "Player"}
              </Badge>
              {isDM && member.role !== "DM" && (
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={isPending}
                  onClick={() => handleRemove(member.id, member.user.name ?? member.user.email ?? "this player")}
                  title="Remove from campaign"
                  aria-label={`Remove ${member.user.name ?? member.user.email ?? "player"}`}
                >
                  <UserMinusIcon className="text-destructive" />
                </Button>
              )}
              {!isDM && isSelf && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                  onClick={handleLeave}
                >
                  Leave
                </Button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
