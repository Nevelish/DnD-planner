import { ExternalLinkIcon } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CharacterForm } from "@/features/characters/components/character-form";
import { DeleteCharacterButton } from "@/features/characters/components/delete-character-button";
import { SheetLinkField } from "@/features/characters/components/sheet-link-field";
import { HeroPoints } from "@/features/characters/components/hero-points";
import { XpProgress } from "@/features/characters/components/xp-progress";
import { PortraitUploader } from "@/features/characters/components/portrait-uploader";
import type { GameTerms } from "@/features/campaigns/gameSystem";
import type { Character } from "@prisma/client";

/** "Elf", "Woodland Elf", or "Elf (Cavern)": the heritage when it names the ancestry. */
function people(character: Character, withHeritage: boolean) {
  const { race, heritage } = character;
  if (!withHeritage || !heritage) return race;
  if (!race || heritage.toLowerCase().includes(race.toLowerCase())) return heritage;
  return `${race} (${heritage})`;
}

export function CharacterCard({
  campaignId,
  character,
  ownerName,
  isOwn,
  isGM = false,
  terms,
  browserFetchUrl,
}: {
  campaignId: string;
  character: Character;
  ownerName: string;
  isOwn: boolean;
  /** The viewer runs the campaign (gives Hero Points). */
  isGM?: boolean;
  terms: GameTerms;
  /** Passed on to the sheet link field (see there). */
  browserFetchUrl?: string;
}) {
  const site = terms.sheet;
  // Linked from this campaign's site (not from the other game's, before a switch).
  const linked = character.sheetSource === site.source;
  const who = people(character, terms.heritageAndBackground);
  // A picture the player uploaded wins over one synced from D&D Beyond.
  const portrait = character.portraitUpdatedAt
    ? `/api/character-portraits/${character.id}?v=${character.portraitUpdatedAt.getTime()}`
    : character.portraitUrl;
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-3">
            {portrait && (
              // Uploaded (ours) or D&D Beyond-hosted, not a known/fixed set of
              // domains — a plain img avoids next/image's remote-host allowlist.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={portrait}
                alt=""
                width={48}
                height={48}
                className="relative h-12 w-12 shrink-0 cursor-zoom-in rounded-full border object-cover transition-transform duration-200 ease-out hover:z-20 hover:scale-[3] hover:shadow-lg"
              />
            )}
            <div>
              <CardTitle>{character.name}</CardTitle>
              <CardDescription>
                Level {character.level} {who ? `${who} ` : ""}
                {character.class} · played by {ownerName}
              </CardDescription>
            </div>
          </div>
          {isOwn && (
            <div className="flex items-center gap-1">
              <CharacterForm
                campaignId={campaignId}
                characterId={character.id}
                terms={terms}
                defaultValues={{
                  name: character.name,
                  class: character.class,
                  level: character.level,
                  race: character.race,
                  heritage: character.heritage,
                  background: character.background,
                  notes: character.notes,
                }}
                trigger={
                  <button className="inline-flex min-h-10 items-center text-sm font-medium underline underline-offset-2 sm:min-h-0">
                    Edit
                  </button>
                }
              />
              <DeleteCharacterButton campaignId={campaignId} characterId={character.id} />
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 pb-6">
        {isOwn && (
          <PortraitUploader
            campaignId={campaignId}
            characterId={character.id}
            uploaded={!!character.portraitUpdatedAt}
            syncedFrom={character.portraitUrl ? "D&D Beyond" : undefined}
          />
        )}
        {terms.heritageAndBackground && character.background && (
          <p className="text-sm">{character.background} background</p>
        )}
        {terms.heroPoints && (
          <HeroPoints
            campaignId={campaignId}
            characterId={character.id}
            points={character.heroPoints}
            canGive={isGM}
            canSpend={isOwn}
          />
        )}
        {terms.xp && (
          <XpProgress xp={character.xp} rules={terms.xp} sheetName={site.name} isOwn={isOwn} linked={linked} />
        )}
        {character.notes && (
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">
            {character.notes}
          </p>
        )}
        {linked && site.openLabel && character.sheetUrl?.startsWith("https://") && (
          <Button variant="outline" size="sm" className="w-fit" asChild>
            <a href={character.sheetUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLinkIcon /> {site.openLabel}
            </a>
          </Button>
        )}
        {isOwn ? (
          <SheetLinkField
            campaignId={campaignId}
            characterId={character.id}
            site={site}
            sheetUrl={linked ? character.sheetUrl : null}
            syncStatus={linked ? character.sheetSyncStatus : "NOT_LINKED"}
            browserFetchUrl={browserFetchUrl}
          />
        ) : (
          linked &&
          character.sheetSyncStatus === "SUCCESS" && (
            <Badge variant="success" className="w-fit">
              Synced from {site.name}
            </Badge>
          )
        )}
      </CardContent>
    </Card>
  );
}
