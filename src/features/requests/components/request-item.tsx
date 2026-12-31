"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  answerDmRequest,
  editDmRequest,
  reopenDmRequest,
  resolveDmRequest,
  saveDmRequestForNextSession,
  withdrawDmRequest,
} from "@/features/requests/actions/requests";
import { errorMessage } from "@/lib/userError";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MarkdownRenderer } from "@/components/markdown/markdown-renderer";
import { useGameTerms } from "@/features/campaigns/components/game-terms";

export type RequestView = {
  id: string;
  kind: "DOWNTIME" | "QUESTION";
  body: string;
  status: "OPEN" | "NEXT_SESSION" | "RESOLVED";
  answer: string | null;
  /** When it was sent, already formatted for the viewer. */
  sentOn: string;
  authorName: string;
  /** The session the DM saved it for, formatted. */
  session: { id: string; when: string } | null;
};

const KIND_LABEL = { DOWNTIME: "Downtime", QUESTION: "Question" } as const;

function statusLine(r: RequestView, forDM: boolean, gm: string) {
  if (r.status === "OPEN") return forDM ? "Waiting for you" : `Waiting for the ${gm}`;
  if (r.status === "NEXT_SESSION") return null; // shown with its session link
  return r.answer ? "Answered" : "Done";
}

/**
 * One downtime request or question, for the player who sent it (who can
 * change or withdraw it until the DM picks it up) or for the DM (who
 * answers it, saves it for the next session, or marks it done).
 */
export function RequestItem({
  campaignId,
  request: r,
  viewer,
}: {
  campaignId: string;
  request: RequestView;
  viewer: "dm" | "author";
}) {
  const router = useRouter();
  const { gm } = useGameTerms();
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<"view" | "answer" | "edit">("view");
  const [text, setText] = useState("");
  const forDM = viewer === "dm";

  const run = (action: () => Promise<unknown>, done: string) =>
    startTransition(async () => {
      try {
        await action();
        toast.success(done);
        setMode("view");
        router.refresh();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });

  const status = statusLine(r, forDM, gm);
  const who = forDM ? `${KIND_LABEL[r.kind]} from ${r.authorName}` : `Your ${r.kind === "DOWNTIME" ? "downtime" : "question"}`;

  return (
    <li id={r.id} aria-label={who} className="flex scroll-mt-20 flex-col gap-3 rounded-md border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium">
          {forDM ? r.authorName : "You"} · <span className="text-muted-foreground">{r.sentOn}</span>
        </span>
        <span className="flex items-center gap-2">
          <Badge variant="outline">{KIND_LABEL[r.kind]}</Badge>
          {status && <Badge variant={r.status === "OPEN" ? "warning" : "secondary"}>{status}</Badge>}
        </span>
      </div>

      {mode === "edit" ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`edit-${r.id}`} className="sr-only">
            Change your request
          </Label>
          <Textarea id={`edit-${r.id}`} value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={2000} />
          <div className="flex gap-2">
            <Button size="sm" disabled={pending} onClick={() => run(() => editDmRequest(campaignId, r.id, { body: text }), "Saved.")}>
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode("view")}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <MarkdownRenderer content={r.body} />
      )}

      {r.status === "NEXT_SESSION" && r.session && (
        <p className="text-sm">
          {forDM ? "Saved for " : `The ${gm} will pick this up at `}
          <Link href={`/campaigns/${campaignId}/sessions/${r.session.id}`} className="underline underline-offset-2">
            the session on {r.session.when}
          </Link>
          .
        </p>
      )}

      {r.answer && mode !== "answer" && (
        <div className="rounded-md bg-muted p-3">
          <p className="mb-1 text-xs font-medium text-muted-foreground">The {gm}&apos;s answer</p>
          <MarkdownRenderer content={r.answer} />
        </div>
      )}

      {mode === "answer" && (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`answer-${r.id}`}>Your answer</Label>
          <Textarea id={`answer-${r.id}`} value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={4000} />
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={pending || !text.trim()}
              onClick={() => run(() => answerDmRequest(campaignId, r.id, { answer: text }), `Answer sent to ${r.authorName}.`)}
            >
              Send answer
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode("view")}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {mode === "view" && forDM && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={r.status === "RESOLVED" ? "ghost" : "default"}
            onClick={() => {
              setText(r.answer ?? "");
              setMode("answer");
            }}
          >
            {r.answer ? "Edit answer" : "Answer"}
          </Button>
          {r.status === "OPEN" && (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => run(() => saveDmRequestForNextSession(campaignId, r.id), "Saved for the next session.")}
            >
              Save for next session
            </Button>
          )}
          {r.status !== "RESOLVED" ? (
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => resolveDmRequest(campaignId, r.id), "Marked as done.")}>
              Mark as done
            </Button>
          ) : (
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => reopenDmRequest(campaignId, r.id), "Reopened.")}>
              Reopen
            </Button>
          )}
        </div>
      )}

      {mode === "view" && !forDM && r.status === "OPEN" && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setText(r.body);
              setMode("edit");
            }}
          >
            Edit
          </Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => withdrawDmRequest(campaignId, r.id), "Withdrawn.")}>
            Withdraw
          </Button>
        </div>
      )}
    </li>
  );
}
