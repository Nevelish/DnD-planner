// Pathfinder XP: a character levels up at 1000 XP, and keeps what's over.
export const XP_PER_LEVEL = 1000;

/** The XP awards the GM picks from most (GM Core's accomplishments). */
export const XP_PRESETS = [
  { amount: 10, label: "Minor" },
  { amount: 30, label: "Moderate" },
  { amount: 80, label: "Major" },
] as const;

/** XP after the character goes from one level to another: 1000 spent per level gained. */
export function xpAfterLevelChange(xp: number, oldLevel: number, newLevel: number) {
  return newLevel > oldLevel ? Math.max(0, xp - XP_PER_LEVEL * (newLevel - oldLevel)) : xp;
}

export const readyToLevel = (xp: number) => xp >= XP_PER_LEVEL;
