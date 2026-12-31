import { GAME_SYSTEM_IDS, GAME_SYSTEMS } from "@/features/campaigns/gameSystem";
import { Label } from "@/components/ui/label";

/** Picks what a campaign plays. Sets the wording and whether D&D Beyond is offered. */
export function GameSystemSelect({ defaultValue = "DND5E" }: { defaultValue?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="gameSystem">Game</Label>
      <select
        id="gameSystem"
        name="gameSystem"
        defaultValue={defaultValue}
        className="h-9 w-full rounded-md border bg-background px-2 text-sm"
      >
        {GAME_SYSTEM_IDS.map((id) => (
          <option key={id} value={id}>
            {GAME_SYSTEMS[id].label}
          </option>
        ))}
      </select>
      <p className="text-xs text-muted-foreground">
        For Pathfinder the planner says GM instead of DM and ancestry instead of race, adds heritage and
        background, and players link their characters to Pathbuilder instead of D&amp;D Beyond.
      </p>
    </div>
  );
}
