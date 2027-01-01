import type { CharacterSheetSource, GameSystem } from "@prisma/client";

import { DND5E } from "@/features/campaigns/game-systems/dnd5e";
import { PF2E } from "@/features/campaigns/game-systems/pf2e";

// Everything the planner does differently per game lives in one definition
// per game (game-systems/*.ts). Adding a game means adding a value to the
// GameSystem enum in prisma/schema.prisma and one file there; the rest of
// the app asks the definition ("does this game track XP?") instead of
// checking which game it is.

export type SheetSite = {
  source: CharacterSheetSource;
  /** "D&D Beyond". */
  name: string;
  /** An example of what to paste. */
  placeholder: string;
  /** Under the field: what works and where to find it. */
  hint: string;
  /** A button to open a linked sheet on the site, if its links are pages people can read. */
  openLabel?: string;
  /** What the roster calls a sheet the site wouldn't give us, if not "Private". */
  privateLabel?: string;
};

/** XP tracked in the planner, awarded by the GM. */
export type XpRules = {
  /** XP to go up a level; what's over is kept. */
  perLevel: number;
  /** The amounts the GM picks from most. */
  presets: readonly { amount: number; label: string }[];
};

export type GameDefinition = {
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
  /** Pathfinder's Hero Points, on the roster. */
  heroPoints: boolean;
  /** XP, if the planner tracks it for this game (null: just the level). */
  xp: XpRules | null;
  /** The GM's party overview on the roster: the party's stats from their
   * linked sheets, Hero Points, and awarding XP (needs `xp`). */
  partyOverview: boolean;
};

/** What the app needs to know about a campaign's game. */
export type GameTerms = GameDefinition;

/** Each game a campaign can be for. */
export const GAME_SYSTEMS: Record<GameSystem, GameDefinition> = { DND5E, PF2E };

export const GAME_SYSTEM_IDS = Object.keys(GAME_SYSTEMS) as GameSystem[];

export const termsFor = (system: GameSystem | null | undefined): GameTerms => GAME_SYSTEMS[system ?? "DND5E"];

export const isGameSystem = (value: unknown): value is GameSystem =>
  typeof value === "string" && Object.hasOwn(GAME_SYSTEMS, value);
