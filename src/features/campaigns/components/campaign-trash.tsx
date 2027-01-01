"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { RotateCcwIcon, Trash2Icon } from "lucide-react";

import { deleteCampaignForever, restoreCampaign } from "@/features/campaigns/actions/campaigns";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/hooks/use-server-action";
import { useConfirm } from "@/components/confirm";

export type TrashedCampaign = {
  id: string;
  name: string;
  kind: "CAMPAIGN" | "ONE_SHOT";
  deletedLabel: string;
  purgeLabel: string;
};

/** The campaigns you deleted in the last 30 days, which you can put back. */
export function CampaignTrash({ campaigns }: { campaigns: TrashedCampaign[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useServerAction();
  const confirm = useConfirm();

  function run<T>(action: () => Promise<T>, done: (result: T) => void) {
    startTransition(async () => {
      done(await action());
      router.refresh();
    });
  }

  return (
    <section aria-label="Trash" className="mt-10 flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Trash2Icon className="size-5 text-muted-foreground" aria-hidden /> Trash
      </h2>
      <p className="text-sm text-muted-foreground">
        Campaigns you deleted. Nobody can see them; put one back and it returns for everyone, as it
        was. After 30 days they&apos;re deleted for good.
      </p>
      <ul className="flex flex-col divide-y rounded-lg border bg-card">
        {campaigns.map((c) => (
          <li
            key={c.id}
            aria-label={c.name}
            className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 flex-col gap-0.5 text-sm">
              <span className="truncate font-medium">
                {c.name}
                {c.kind === "ONE_SHOT" && <span className="font-normal text-muted-foreground"> · One-shot</span>}
              </span>
              <span className="text-xs text-muted-foreground">
                Deleted on {c.deletedLabel}. Gone for good on {c.purgeLabel}.
              </span>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={isPending}
                onClick={() =>
                  run(
                    () => restoreCampaign(c.id),
                    ({ href }) =>
                      toast.success(`“${c.name}” is back.`, {
                        action: { label: "Open", onClick: () => router.push(href) },
                      }),
                  )
                }
              >
                <RotateCcwIcon /> Put back
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={isPending}
                onClick={async () => {
                  const yes = await confirm({
                    title: `Delete “${c.name}” for good?`,
                    description: "Its sessions, notes and roster go with it. This can't be undone.",
                    confirmLabel: "Delete for good",
                    destructive: true,
                  });
                  if (!yes) return;
                  run(
                    () => deleteCampaignForever(c.id),
                    () => toast.success("Deleted for good."),
                  );
                }}
              >
                <Trash2Icon /> Delete for good
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
