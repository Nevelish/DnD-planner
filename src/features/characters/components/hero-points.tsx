"use client";

import { toast } from "sonner";
import { MinusIcon, PlusIcon } from "lucide-react";

import { changeHeroPoints, startSessionHeroPoints } from "@/features/characters/actions/heroPoints";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useServerAction } from "@/hooks/use-server-action";

/** Three pips, filled for each Hero Point. */
export function HeroPointPips({ points, className }: { points: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1", className)} role="img" aria-label={`${points} of 3 Hero Points`}>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          aria-hidden
          className={cn("size-2.5 rotate-45 border border-primary", i < points ? "bg-primary" : "bg-transparent")}
        />
      ))}
    </span>
  );
}

/**
 * A character's Hero Points on the roster. Everyone sees them; the GM gives
 * and takes them, and the player can spend their own.
 */
export function HeroPoints({
  campaignId,
  characterId,
  points,
  canGive,
  canSpend,
}: {
  campaignId: string;
  characterId: string;
  points: number;
  canGive: boolean;
  canSpend: boolean;
}) {
  const [isPending, startTransition] = useServerAction();
  const change = (delta: 1 | -1, done: string) =>
    startTransition(async () => {
      await changeHeroPoints(campaignId, characterId, delta);
      toast.success(done);
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-medium text-muted-foreground">Hero Points</span>
      <HeroPointPips points={points} />
      {canGive ? (
        <span className="flex gap-1">
          <Button
            size="icon"
            variant="ghost"
            className="size-10 sm:size-7"
            disabled={isPending || points <= 0}
            aria-label="Take a Hero Point"
            onClick={() => change(-1, "Hero Point taken.")}
          >
            <MinusIcon />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="size-10 sm:size-7"
            disabled={isPending || points >= 3}
            aria-label="Give a Hero Point"
            onClick={() => change(1, "Hero Point given.")}
          >
            <PlusIcon />
          </Button>
        </span>
      ) : (
        canSpend && (
          <Button size="sm" variant="outline" disabled={isPending || points <= 0} onClick={() => change(-1, "Hero Point spent.")}>
            Spend one
          </Button>
        )
      )}
    </div>
  );
}

/** For the GM at the start of a session: everyone back to 1 Hero Point. */
export function StartSessionHeroPointsButton({ campaignId }: { campaignId: string }) {
  const [isPending, startTransition] = useServerAction();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          await startSessionHeroPoints(campaignId);
          toast.success("Everyone has 1 Hero Point.");
        })
      }
    >
      New session: everyone to 1 Hero Point
    </Button>
  );
}
