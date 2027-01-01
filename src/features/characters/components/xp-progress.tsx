import { Badge } from "@/components/ui/badge";
import { readyToLevel } from "@/features/characters/xp";
import type { XpRules } from "@/features/campaigns/gameSystem";

/** A character's XP towards the next level, on their roster card, in games
 * whose XP the planner tracks (Pathfinder). */
export function XpProgress({
  xp,
  rules,
  sheetName,
  isOwn,
  linked,
}: {
  xp: number;
  rules: XpRules;
  /** Where the player levels up a linked character: "Pathbuilder". */
  sheetName: string;
  isOwn: boolean;
  linked: boolean;
}) {
  const ready = readyToLevel(xp, rules);
  const perLevel = rules.perLevel;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">XP</span>
        <div
          className="h-1.5 w-28 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="XP towards the next level"
          aria-valuemin={0}
          aria-valuemax={perLevel}
          aria-valuenow={Math.min(xp, perLevel)}
        >
          <div className="h-full bg-primary" style={{ width: `${Math.min(100, (xp / perLevel) * 100)}%` }} />
        </div>
        <span className="text-xs tabular-nums">
          {xp} / {perLevel}
        </span>
        {ready && <Badge variant="success">Ready to level up</Badge>}
      </div>
      {ready && isOwn && (
        <p className="text-xs text-muted-foreground">
          {linked
            ? `Level up in ${sheetName}, then press Sync below: the XP it took comes off here.`
            : "Level up, then change your level with Edit: the XP it took comes off here."}
        </p>
      )}
    </div>
  );
}
