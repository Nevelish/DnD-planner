"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { HourglassIcon, MessageCircleQuestionIcon } from "lucide-react";

import { sendDmRequest } from "@/features/requests/actions/requests";
import { errorMessage } from "@/lib/userError";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useGameTerms } from "@/features/campaigns/components/game-terms";

const KINDS = [
  {
    value: "DOWNTIME",
    label: "Downtime",
    icon: HourglassIcon,
    hint: "What your character does between sessions",
    placeholder: "Between sessions, I'd like to visit the temple of Lathander and ask about the amulet…",
  },
  {
    value: "QUESTION",
    label: "Question",
    icon: MessageCircleQuestionIcon,
    hint: "Something you'd like to know, or check with the {gm}",
    placeholder: "Would my character know who the masked woman at the docks was?",
  },
] as const;

/** A player's private note to the DM: downtime, or a question. */
export function RequestForm({ campaignId }: { campaignId: string }) {
  const router = useRouter();
  const { gm } = useGameTerms();
  const [pending, startTransition] = useTransition();
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("DOWNTIME");
  const [body, setBody] = useState("");
  const current = KINDS.find((k) => k.value === kind)!;

  function submit() {
    startTransition(async () => {
      try {
        await sendDmRequest(campaignId, { kind, body });
        toast.success(`Sent to the ${gm}. You'll be told when they answer.`);
        setBody("");
        router.refresh();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <form action={submit} className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">What is it?</legend>
        <div className="grid grid-cols-2 gap-2">
          {KINDS.map(({ value, label, icon: Icon }) => (
            <Button
              key={value}
              type="button"
              variant="outline"
              aria-pressed={kind === value}
              onClick={() => setKind(value)}
              className={cn(kind === value && "border-primary bg-primary/10 text-foreground hover:bg-primary/15")}
            >
              <Icon /> {label}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{current.hint.replace("{gm}", gm)}. Only the {gm} sees it.</p>
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="request-body">Your {kind === "DOWNTIME" ? "downtime" : "question"}</Label>
        <Textarea
          id="request-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={4}
          maxLength={2000}
          placeholder={current.placeholder}
          required
        />
      </div>
      <div>
        <Button type="submit" disabled={pending || !body.trim()}>
          {pending ? "Sending…" : `Send to the ${gm}`}
        </Button>
      </div>
    </form>
  );
}
