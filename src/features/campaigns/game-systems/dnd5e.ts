import type { GameDefinition } from "@/features/campaigns/gameSystem";

/** D&D 5th edition. */
export const DND5E: GameDefinition = {
  label: "D&D 5e",
  gm: "DM",
  ancestry: "Race",
  heritageAndBackground: false,
  sheet: {
    source: "DNDBEYOND",
    name: "D&D Beyond",
    placeholder: "https://www.dndbeyond.com/characters/12345678",
    hint: "Best-effort: only works if the sheet is public on D&D Beyond.",
    openLabel: "Open on D&D Beyond",
  },
  heroPoints: false,
  xp: null, // D&D groups mostly level by milestone: the roster just shows the level
  partyOverview: false,
};
