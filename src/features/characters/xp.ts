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

/** The most XP one award can give. */
export const MAX_XP_AWARD = 5000;

/** An award's amount, checked: a whole number from 1 to 5000. */
export function readXpAmount(value: unknown): { amount: number } | { error: string } {
  const amount = Number(value);
  return Number.isInteger(amount) && amount >= 1 && amount <= MAX_XP_AWARD
    ? { amount }
    : { error: `XP must be a whole number from 1 to ${MAX_XP_AWARD}.` };
}

/** What the party is told about an award: who's ready to level up, or
 * everyone's progress towards the next level. */
export function xpAwardMessage(amount: number, reason: string | null, characters: { name: string; xp: number }[]) {
  const ready = characters.filter((c) => readyToLevel(c.xp)).map((c) => c.name);
  return {
    title: `+${amount} XP${reason ? `: ${reason}` : ""}`,
    body: ready.length
      ? `Ready to level up: ${ready.join(", ")}! Level up in Pathbuilder, then press Sync on the roster.`
      : characters.map((c) => `${c.name}: ${c.xp} / ${XP_PER_LEVEL} XP`).join(", "),
  };
}
