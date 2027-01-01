"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileTextIcon, RotateCcwIcon, Trash2Icon } from "lucide-react";

import { deleteTrashItemForever, emptyTrash, restoreTrashItem } from "@/features/notebooks/actions/trash";
import type { TrashEntry } from "@/features/notebooks/trash";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/hooks/use-server-action";
import { useConfirm } from "@/components/confirm";

export type TrashSection = {
  key: "mine" | "party" | "pictures";
  title: string;
  entries: (TrashEntry & { deletedLabel: string; purgeLabel: string })[];
  canEmpty: boolean;
};

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function TrashList({ campaignId, sections }: { campaignId: string; sections: TrashSection[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useServerAction();
  const confirm = useConfirm();

  function run<T>(action: () => Promise<T>, done: (result: T) => void) {
    startTransition(async () => {
      done(await action());
      router.refresh();
    });
  }

  const restore = (entry: TrashEntry) =>
    run(
      () => restoreTrashItem(campaignId, entry.id),
      ({ href }) =>
        toast.success(entry.type === "PAGE" ? `“${entry.title}” put back.` : "Picture put back.", {
          action: { label: "Open", onClick: () => router.push(href) },
        }),
    );

  const forever = async (entry: TrashEntry) => {
    const what = entry.type === "PAGE" ? `“${entry.title}”` : "this picture";
    const yes = await confirm({
      title: `Delete ${what} for good?`,
      description: "This can't be undone.",
      confirmLabel: "Delete for good",
      destructive: true,
    });
    if (!yes) return;
    run(
      () => deleteTrashItemForever(campaignId, entry.id),
      () => toast.success("Deleted for good."),
    );
  };

  const empty = async (section: TrashSection) => {
    const n = section.entries.length;
    const yes = await confirm({
      title: `Empty the ${section.title} Trash?`,
      description: `${n === 1 ? "The item" : `All ${n} items`} in it will be deleted for good. This can't be undone.`,
      confirmLabel: "Empty Trash",
      destructive: true,
    });
    if (!yes) return;
    run(
      () => emptyTrash(campaignId, section.key),
      ({ deleted }) => toast.success(`${deleted} ${deleted === 1 ? "item" : "items"} deleted for good.`),
    );
  };

  if (sections.every((s) => s.entries.length === 0)) {
    return <p className="text-sm text-muted-foreground">The Trash is empty.</p>;
  }

  return (
    <div className="flex flex-col gap-8">
      {sections.map((section) => (
        <section key={section.key} aria-label={`${section.title} Trash`} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">
              {section.title} <span className="font-normal text-muted-foreground">({section.entries.length})</span>
            </h3>
            {section.canEmpty && section.entries.length > 0 && (
              <Button size="sm" variant="outline" disabled={isPending} onClick={() => empty(section)}>
                <Trash2Icon /> Empty
              </Button>
            )}
          </div>

          {section.entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing here.</p>
          ) : (
            <ul className={section.key === "pictures" ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3" : "flex flex-col divide-y rounded-lg border"}>
              {section.entries.map((entry) => (
                <li
                  key={entry.id}
                  aria-label={entry.title}
                  className={
                    entry.type === "PICTURE"
                      ? "flex flex-col overflow-hidden rounded-lg border bg-card"
                      : "flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between"
                  }
                >
                  {entry.type === "PICTURE" && entry.url && (
                    <div className="bg-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element -- private, served by the app's own route */}
                      <img src={entry.url} alt="" loading="lazy" className="aspect-video w-full object-contain" />
                    </div>
                  )}
                  <div className={entry.type === "PICTURE" ? "flex flex-col gap-1 p-3 text-sm" : "flex min-w-0 flex-col gap-1 text-sm"}>
                    <span className="flex items-center gap-1.5 font-medium">
                      {entry.type === "PAGE" && <FileTextIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                      <span className="truncate">{entry.title}</span>
                    </span>
                    {entry.wasPrep && <span className="text-xs text-muted-foreground">Session prep</span>}
                    {entry.excerpt && <span className="line-clamp-2 text-muted-foreground">{entry.excerpt}</span>}
                    <span className="text-xs text-muted-foreground">
                      {entry.type === "PICTURE" && `${formatBytes(entry.size)} · `}
                      Deleted {entry.deletedBy ? `by ${entry.deletedBy} ` : ""}on {entry.deletedLabel}. Gone for good on{" "}
                      {entry.purgeLabel}.
                    </span>
                  </div>
                  <div className={entry.type === "PICTURE" ? "mt-auto flex flex-wrap gap-2 px-3 pb-3" : "flex shrink-0 flex-wrap gap-2"}>
                    <Button size="sm" variant="outline" disabled={isPending} onClick={() => restore(entry)}>
                      <RotateCcwIcon /> Put back
                    </Button>
                    {entry.canDeleteForever && (
                      <Button size="sm" variant="ghost" disabled={isPending} onClick={() => forever(entry)}>
                        <Trash2Icon /> Delete for good
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
