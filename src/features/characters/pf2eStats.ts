// A Pathfinder 2e character's numbers, worked out from its Pathbuilder build
// (Character.sheetSnapshot) for the GM's party overview. Pathbuilder's export
// has scores and proficiency ranks rather than finished modifiers, so this
// does the sums the usual way:
//   modifier = attribute modifier + (rank bonus + level, if trained)
// Proficiencies come as 0 (untrained), 2 (trained), 4 (expert), 6 (master)
// and 8 (legendary), as in Pathmuncher's parser and its sample exports.

export const RANK_LETTERS = ["U", "T", "E", "M", "L"] as const;
export const RANK_NAMES = ["Untrained", "Trained", "Expert", "Master", "Legendary"] as const;

type Ability = "str" | "dex" | "con" | "int" | "wis" | "cha";

export const SKILLS: { key: string; name: string; ability: Ability }[] = [
  { key: "acrobatics", name: "Acrobatics", ability: "dex" },
  { key: "arcana", name: "Arcana", ability: "int" },
  { key: "athletics", name: "Athletics", ability: "str" },
  { key: "crafting", name: "Crafting", ability: "int" },
  { key: "deception", name: "Deception", ability: "cha" },
  { key: "diplomacy", name: "Diplomacy", ability: "cha" },
  { key: "intimidation", name: "Intimidation", ability: "cha" },
  { key: "medicine", name: "Medicine", ability: "wis" },
  { key: "nature", name: "Nature", ability: "wis" },
  { key: "occultism", name: "Occultism", ability: "int" },
  { key: "performance", name: "Performance", ability: "cha" },
  { key: "religion", name: "Religion", ability: "wis" },
  { key: "society", name: "Society", ability: "int" },
  { key: "stealth", name: "Stealth", ability: "dex" },
  { key: "survival", name: "Survival", ability: "wis" },
  { key: "thievery", name: "Thievery", ability: "dex" },
];

/** A check: its proficiency rank (0 untrained to 4 legendary) and total modifier. */
export type Stat = { rank: number; value: number };

export type PartyStats = {
  level: number;
  hp: number;
  ac: number | null;
  perception: Stat;
  fortitude: Stat;
  reflex: Stat;
  will: Stat;
  /** 10 + key attribute + class DC proficiency. */
  classDC: number | null;
  speed: number | null;
  /** By skill key ("thievery"). */
  skills: Record<string, Stat>;
  lores: { name: string; stat: Stat }[];
  languages: string[];
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const abilityMod = (score: unknown) => Math.floor((num(score) - 10) / 2);

/**
 * An item bonus Pathbuilder lists for a check, if any. Its `mods` is keyed by
 * the check's name with the bonuses under it ({ "Stealth": { "Item Bonus": 1 } });
 * only item bonuses count, as the others depend on the situation.
 */
function itemBonus(mods: unknown, name: string) {
  if (!isObject(mods)) return 0;
  const entry = Object.entries(mods).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];
  if (!isObject(entry)) return 0;
  return Math.max(0, ...Object.entries(entry).filter(([key]) => /item/i.test(key)).map(([, v]) => num(v)));
}

/** The character's numbers, or null if the snapshot isn't a Pathbuilder build. */
export function partyStats(snapshot: unknown, fallbackLevel: number): PartyStats | null {
  if (!isObject(snapshot) || !isObject(snapshot.abilities) || !isObject(snapshot.proficiencies)) return null;
  const abilities = snapshot.abilities;
  const profs = snapshot.proficiencies;
  const attributes = isObject(snapshot.attributes) ? snapshot.attributes : {};
  const level = Number.isInteger(snapshot.level) && num(snapshot.level) >= 1 ? num(snapshot.level) : fallbackLevel;
  const mod = (ability: Ability) => abilityMod(abilities[ability]);

  const stat = (proficiency: unknown, ability: Ability, name: string): Stat => {
    const p = Math.max(0, Math.min(8, num(proficiency)));
    return {
      rank: Math.round(p / 2),
      value: mod(ability) + (p > 0 ? p + level : 0) + itemBonus(snapshot.mods, name),
    };
  };

  const skills: Record<string, Stat> = {};
  for (const skill of SKILLS) skills[skill.key] = stat(profs[skill.key], skill.ability, skill.name);

  const lores = (Array.isArray(snapshot.lores) ? snapshot.lores : [])
    .filter((lore): lore is [string, unknown] => Array.isArray(lore) && typeof lore[0] === "string")
    .map(([name, p]) => ({ name: name.slice(0, 60), stat: stat(p, "int", `${name} Lore`) }));

  const languages = (Array.isArray(snapshot.languages) ? snapshot.languages : [])
    .filter((l): l is string => typeof l === "string" && l.trim() !== "" && l !== "None selected")
    .map((l) => l.trim().slice(0, 40));

  const keyAbility = typeof snapshot.keyability === "string" && snapshot.keyability in abilities ? (snapshot.keyability as Ability) : null;
  const classDCProf = num(profs.classDC);
  const ac = isObject(snapshot.acTotal) && typeof snapshot.acTotal.acTotal === "number" ? snapshot.acTotal.acTotal : null;
  const speed = typeof attributes.speed === "number" ? attributes.speed + num(attributes.speedBonus) : null;

  return {
    level,
    // Ancestry HP once, then class HP + Constitution (+ any per-level bonus, e.g. Toughness) each level.
    hp: num(attributes.ancestryhp) + num(attributes.bonushp) + (num(attributes.classhp) + mod("con") + num(attributes.bonushpPerLevel)) * level,
    ac,
    perception: stat(profs.perception, "wis", "Perception"),
    fortitude: stat(profs.fortitude, "con", "Fortitude"),
    reflex: stat(profs.reflex, "dex", "Reflex"),
    will: stat(profs.will, "wis", "Will"),
    classDC: keyAbility && classDCProf > 0 ? 10 + mod(keyAbility) + classDCProf + level : null,
    speed,
    skills,
    lores,
    languages,
  };
}

export const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
