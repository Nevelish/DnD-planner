import { Badge } from "@/components/ui/badge";
import { XP_PER_LEVEL, readyToLevel } from "@/features/characters/xp";

/** A character's XP towards the next level, on their roster card (Pathfinder). */
export function XpProgress({ xp, isOwn, linked }: { xp: number; isOwn: boolean; linked: boolean }) {
  const ready = readyToLevel(xp);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">XP</span>
        <div
          className="h-1.5 w-28 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="XP towards the next level"
          aria-valuemin={0}
          aria-valuemax={XP_PER_LEVEL}
          aria-valuenow={Math.min(xp, XP_PER_LEVEL)}
        >
          <div className="h-full bg-primary" style={{ width: `${Math.min(100, (xp / XP_PER_LEVEL) * 100)}%` }} />
        </div>
        <span className="text-xs tabular-nums">
          {xp} / {XP_PER_LEVEL}
        </span>
        {ready && <Badge variant="success">Ready to level up</Badge>}
      </div>
      {ready && isOwn && (
        <p className="text-xs text-muted-foreground">
          {linked
            ? "Level up in Pathbuilder, then press Sync below: the XP it took comes off here."
            : "Level up, then change your level with Edit: the XP it took comes off here."}
        </p>
      )}
    </div>
  );
}
