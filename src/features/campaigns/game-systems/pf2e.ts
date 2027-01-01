import type { GameDefinition } from "@/features/campaigns/gameSystem";

/** Pathfinder 2nd edition (remaster). */
export const PF2E: GameDefinition = {
  label: "Pathfinder 2e",
  gm: "GM",
  ancestry: "Ancestry",
  heritageAndBackground: true,
  sheet: {
    source: "PATHBUILDER",
    name: "Pathbuilder",
    placeholder: "Build ID, e.g. 123456",
    hint: "In Pathbuilder, export your character as JSON and paste the ID it gives you (or the link). Best-effort.",
    // An exported build that's gone reads as "private" to the importer.
    privateLabel: "Build not found",
  },
  heroPoints: true,
  xp: {
    // A character levels up at 1000 XP, and keeps what's over.
    perLevel: 1000,
    // The awards the GM picks from most (GM Core's accomplishments).
    presets: [
      { amount: 10, label: "Minor" },
      { amount: 30, label: "Moderate" },
      { amount: 80, label: "Major" },
    ],
  },
  partyOverview: true, // read from the players' Pathbuilder builds
};
