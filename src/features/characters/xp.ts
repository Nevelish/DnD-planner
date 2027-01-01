// XP tracked in the planner, for games whose definition has XP rules
// (Pathfinder: 1000 a level). Plain code, so xp.test.ts checks it.

import type { GameTerms, XpRules } from "@/features/campaigns/gameSystem";

/** XP after the character goes from one level to another: each level gained
 * spends what it took. Games without XP rules keep whatever's there. */
export function xpAfterLevelChange(xp: number, oldLevel: number, newLevel: number, rules: XpRules | null) {
  if (!rules || newLevel <= oldLevel) return xp;
  return Math.max(0, xp - rules.perLevel * (newLevel - oldLevel));
}

export const readyToLevel = (xp: number, rules: XpRules) => xp >= rules.perLevel;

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
export function xpAwardMessage(
  amount: number,
  reason: string | null,
  characters: { name: string; xp: number }[],
  terms: Pick<GameTerms, "sheet"> & { xp: XpRules },
) {
  const ready = characters.filter((c) => readyToLevel(c.xp, terms.xp)).map((c) => c.name);
  return {
    title: `+${amount} XP${reason ? `: ${reason}` : ""}`,
    body: ready.length
      ? `Ready to level up: ${ready.join(", ")}! Level up in ${terms.sheet.name}, then press Sync on the roster.`
      : characters.map((c) => `${c.name}: ${c.xp} / ${terms.xp.perLevel} XP`).join(", "),
  };
}
