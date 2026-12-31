import type { CharacterSheetSource, GameSystem } from "@prisma/client";

export type SheetSite = {
  source: CharacterSheetSource;
  /** "D&D Beyond". */
  name: string;
  /** An example of what to paste. */
  placeholder: string;
  /** Under the field: what works and where to find it. */
  hint: string;
};

export type GameTerms = {
  /** "D&D 5e", for the settings. */
  label: string;
  /** Who runs the game: "DM" or "GM". */
  gm: string;
  /** What the roster calls a character's people: "Race" or "Ancestry". */
  ancestry: string;
  /** Pathfinder's heritage and background, on the roster. */
  heritageAndBackground: boolean;
  /** Where characters' sheets can be linked from. */
  sheet: SheetSite;
  /** Pathfinder's Hero Points and the GM's party overview, on the roster. */
  heroPoints: boolean;
};

/** Each game a campaign can be for, and the words the planner uses for it. */
export const GAME_SYSTEMS: Record<GameSystem, GameTerms> = {
  DND5E: {
    label: "D&D 5e",
    gm: "DM",
    ancestry: "Race",
    heritageAndBackground: false,
    sheet: {
      source: "DNDBEYOND",
      name: "D&D Beyond",
      placeholder: "https://www.dndbeyond.com/characters/12345678",
      hint: "Best-effort: only works if the sheet is public on D&D Beyond.",
    },
    heroPoints: false,
  },
  PF2E: {
    label: "Pathfinder 2e",
    gm: "GM",
    ancestry: "Ancestry",
    heritageAndBackground: true,
    sheet: {
      source: "PATHBUILDER",
      name: "Pathbuilder",
      placeholder: "Build ID, e.g. 123456",
      hint: "In Pathbuilder, export your character as JSON and paste the ID it gives you (or the link). Best-effort.",
    },
    heroPoints: true,
  },
};

export const GAME_SYSTEM_IDS = Object.keys(GAME_SYSTEMS) as GameSystem[];

export const termsFor = (system: GameSystem | null | undefined): GameTerms => GAME_SYSTEMS[system ?? "DND5E"];

export const isGameSystem = (value: unknown): value is GameSystem =>
  typeof value === "string" && value in GAME_SYSTEMS;
