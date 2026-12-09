import type { GameSystem } from "@prisma/client";

export type GameTerms = {
  /** "D&D 5e", for the settings. */
  label: string;
  /** Who runs the game: "DM" or "GM". */
  gm: string;
  /** What the roster calls a character's people: "Race" or "Ancestry". */
  ancestry: string;
  /** Whether characters can be linked to D&D Beyond. */
  dndBeyond: boolean;
};

/** Each game a campaign can be for, and the words the planner uses for it. */
export const GAME_SYSTEMS: Record<GameSystem, GameTerms> = {
  DND5E: { label: "D&D 5e", gm: "DM", ancestry: "Race", dndBeyond: true },
  PF2E: { label: "Pathfinder 2e", gm: "GM", ancestry: "Ancestry", dndBeyond: false },
};

export const GAME_SYSTEM_IDS = Object.keys(GAME_SYSTEMS) as GameSystem[];

export const termsFor = (system: GameSystem | null | undefined): GameTerms => GAME_SYSTEMS[system ?? "DND5E"];

export const isGameSystem = (value: unknown): value is GameSystem =>
  typeof value === "string" && value in GAME_SYSTEMS;
