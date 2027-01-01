import type { Character } from "@prisma/client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { HeroPointPips, StartSessionHeroPointsButton } from "@/features/characters/components/hero-points";
import { AwardXpDialog, UndoXpAwardButton, type XpSessionOption } from "@/features/characters/components/award-xp-dialog";
import { RANK_LETTERS, RANK_NAMES, SKILLS, partyStats, signed, type PartyStats, type Stat } from "@/features/characters/pf2eStats";
import { cn } from "@/lib/utils";
import { readyToLevel } from "@/features/characters/xp";
import type { XpRules } from "@/features/campaigns/gameSystem";

type Row = { character: Character; stats: PartyStats };

/** A recent XP award, for the log under the overview. */
export type XpAwardEntry = { id: string; amount: number; reason: string | null; when: string; session: string | null; names: string[] };

/** "E +12": the rank letter (spelled out for screen readers) and the modifier. */
function Check({ stat, best }: { stat: Stat; best?: boolean }) {
  return (
    <span className={cn("whitespace-nowrap tabular-nums", stat.rank === 0 && "text-muted-foreground", best && "font-semibold")}>
      <abbr title={RANK_NAMES[stat.rank]} className="mr-1 text-xs no-underline opacity-70">
        {RANK_LETTERS[stat.rank]}
      </abbr>
      {signed(stat.value)}
    </span>
  );
}

const firstName = (name: string) => name.split(/\s+/)[0];

/**
 * The GM's view of a Pathfinder party, from the players' Pathbuilder builds:
 * defences and saves side by side, who's best at each skill (and which skills
 * nobody has), and who speaks what. Plus Hero Points (reset at the start of a
 * session) and XP: awarding it, and what was given lately.
 */
export function PartyOverview({
  campaignId,
  characters,
  xp,
  xpSessions,
  xpAwards,
}: {
  campaignId: string;
  characters: Character[];
  /** The game's XP rules. */
  xp: XpRules;
  /** Recently played sessions, to award XP for. */
  xpSessions: XpSessionOption[];
  xpAwards: XpAwardEntry[];
}) {
  const rows: Row[] = [];
  const unlinked: Character[] = [];
  for (const character of characters) {
    // The stats are read from Pathbuilder's export, the sheet site for Pathfinder.
    const stats = character.sheetSource === "PATHBUILDER" ? partyStats(character.sheetSnapshot, character.level) : null;
    if (stats) rows.push({ character, stats });
    else unlinked.push(character);
  }

  const languages = new Map<string, string[]>();
  for (const { character, stats } of rows) {
    for (const language of stats.languages) languages.set(language, [...(languages.get(language) ?? []), character.name]);
  }
  const lores = rows.flatMap(({ character, stats }) => stats.lores.map((lore) => ({ who: character.name, ...lore })));

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Party overview</CardTitle>
            <CardDescription>Only you see this. Worked out from each player&apos;s Pathbuilder build.</CardDescription>
          </div>
          {characters.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <AwardXpDialog
                campaignId={campaignId}
                characters={characters.map((c) => ({ id: c.id, name: c.name }))}
                sessions={xpSessions}
                presets={xp.presets}
              />
              <StartSessionHeroPointsButton campaignId={campaignId} />
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-6 pb-6 text-sm">
        {rows.length === 0 ? (
          <p className="text-muted-foreground">
            Nothing to show yet: this fills in once players link their characters to Pathbuilder on their cards below.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-0" aria-label="Party at a glance">
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th scope="col" className="sticky left-0 bg-card pr-3 pb-2 text-left font-medium text-foreground">
                      Character
                    </th>
                    {["Level", "XP", "HP", "AC", "Perception", "Fortitude", "Reflex", "Will", "Class DC", "Speed", "Hero Points"].map((h) => (
                      <th key={h} scope="col" className="px-2 pb-2 text-right font-normal whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ character, stats }) => (
                    <tr key={character.id}>
                      <th scope="row" className="sticky left-0 border-t bg-card py-2 pr-3 text-left font-normal whitespace-nowrap">
                        {character.name}
                      </th>
                      <td className="border-t px-2 py-2 text-right tabular-nums">{stats.level}</td>
                      <td className="border-t px-2 py-2 text-right whitespace-nowrap tabular-nums">
                        {character.xp}
                        {readyToLevel(character.xp, xp) && (
                          <span className="ml-1 text-xs text-emerald-700 dark:text-emerald-400">level up</span>
                        )}
                      </td>
                      <td className="border-t px-2 py-2 text-right tabular-nums">{stats.hp}</td>
                      <td className="border-t px-2 py-2 text-right tabular-nums">{stats.ac ?? "–"}</td>
                      {(["perception", "fortitude", "reflex", "will"] as const).map((k) => (
                        <td key={k} className="border-t px-2 py-2 text-right">
                          <Check stat={stats[k]} />
                        </td>
                      ))}
                      <td className="border-t px-2 py-2 text-right tabular-nums">{stats.classDC ?? "–"}</td>
                      <td className="border-t px-2 py-2 text-right whitespace-nowrap tabular-nums">
                        {stats.speed === null ? "–" : `${stats.speed} ft`}
                      </td>
                      <td className="border-t px-2 py-2 text-right">
                        <HeroPointPips points={character.heroPoints} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-0 sm:w-auto sm:min-w-96" aria-label="Skills">
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th scope="col" className="sticky left-0 bg-card pr-3 pb-2 text-left font-medium text-foreground">
                      Skill
                    </th>
                    {rows.map(({ character }) => (
                      <th key={character.id} scope="col" className="px-2 pb-2 text-right font-normal whitespace-nowrap" title={character.name}>
                        {firstName(character.name)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {SKILLS.map((skill) => {
                    const stats = rows.map((r) => r.stats.skills[skill.key]);
                    const nobody = stats.every((s) => s.rank === 0);
                    const best = Math.max(...stats.map((s) => s.value));
                    return (
                      <tr key={skill.key}>
                        <th scope="row" className="sticky left-0 border-t bg-card py-1.5 pr-3 text-left font-normal whitespace-nowrap">
                          {skill.name}
                          {nobody && (
                            <span className="ml-2 text-xs text-amber-700 dark:text-amber-400">nobody trained</span>
                          )}
                        </th>
                        {stats.map((s, i) => (
                          <td key={rows[i].character.id} className="border-t px-2 py-1.5 text-right">
                            <Check stat={s} best={!nobody && rows.length > 1 && s.value === best} />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {lores.length > 0 && (
              <div className="flex flex-col gap-1">
                <h3 className="font-medium">Lore</h3>
                <ul className="flex flex-wrap gap-x-4 gap-y-1">
                  {lores.map((lore) => (
                    <li key={`${lore.who}-${lore.name}`}>
                      {lore.name} Lore: {lore.who} <Check stat={lore.stat} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {languages.size > 0 && (
              <div className="flex flex-col gap-1">
                <h3 className="font-medium">Languages</h3>
                <ul className="flex flex-col gap-0.5">
                  {[...languages.entries()]
                    .sort(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b))
                    .map(([language, who]) => (
                      <li key={language}>
                        <span className="font-medium">{language}</span>:{" "}
                        {who.length === rows.length && rows.length > 1 ? "everyone" : who.join(", ")}
                      </li>
                    ))}
                </ul>
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              U/T/E/M/L: untrained, trained, expert, master, legendary. Modifiers are attribute + proficiency, plus item bonuses
              Pathbuilder lists; Pathbuilder itself has the final word. The highest in each skill is in bold.
            </p>
          </>
        )}

        {xpAwards.length > 0 && (
          <div className="flex flex-col gap-1">
            <h3 className="font-medium">Recent XP</h3>
            <ul className="flex flex-col">
              {xpAwards.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-2 border-t py-1">
                  <span className="font-medium tabular-nums">+{a.amount}</span>
                  {a.reason && <span>{a.reason}</span>}
                  <span className="text-xs text-muted-foreground">
                    {[a.session ?? a.when, a.names.length === characters.length ? "everyone" : a.names.join(", ")].join(" · ")}
                  </span>
                  <span className="ml-auto">
                    <UndoXpAwardButton campaignId={campaignId} awardId={a.id} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {unlinked.length > 0 && rows.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Not linked to Pathbuilder, so not shown: {unlinked.map((c) => c.name).join(", ")}.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
