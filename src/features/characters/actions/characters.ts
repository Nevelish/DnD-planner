"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { requireMember } from "@/lib/permissions";
import { characterSchema } from "@/features/characters/validations/character";
import { SHEET_SITES } from "@/features/characters/sheets";
import { UserError } from "@/lib/userError";
import { campaignTerms } from "@/features/campaigns/terms";
import { xpAfterLevelChange } from "@/features/characters/xp";
import { ownsCharacter } from "@/lib/access";

function parseCharacterForm(formData: FormData) {
  const parsed = characterSchema.safeParse({
    name: formData.get("name"),
    class: formData.get("class"),
    level: formData.get("level"),
    race: formData.get("race"),
    heritage: formData.get("heritage"),
    background: formData.get("background"),
    notes: formData.get("notes"),
  });
  if (!parsed.success) {
    throw new UserError(parsed.error.issues[0]?.message ?? "Invalid input.");
  }
  return parsed.data;
}

async function requireOwnCharacter(campaignId: string, characterId: string) {
  const membership = await requireMember(campaignId);
  const character = await prisma.character.findUnique({ where: { id: characterId } });
  if (!character || !ownsCharacter(membership, character)) {
    throw new UserError("You can only manage your own character.");
  }
  return { membership, character };
}

export async function createCharacter(campaignId: string, formData: FormData) {
  const membership = await requireMember(campaignId);
  const data = parseCharacterForm(formData);

  await prisma.character.create({
    data: { campaignId, memberId: membership.id, ...data },
  });

  revalidatePath(`/campaigns/${campaignId}/roster`);
}

export async function updateCharacter(
  campaignId: string,
  characterId: string,
  formData: FormData,
) {
  const { character } = await requireOwnCharacter(campaignId, characterId);
  const data = parseCharacterForm(formData);
  const { xp: xpRules } = await campaignTerms(campaignId);

  await prisma.character.update({
    where: { id: characterId },
    // Levelling up spends the XP it took (Pathfinder: 1000 a level).
    data: { ...data, xp: xpAfterLevelChange(character.xp, character.level, data.level, xpRules) },
  });
  revalidatePath(`/campaigns/${campaignId}/roster`);
}

export async function deleteCharacter(campaignId: string, characterId: string) {
  await requireOwnCharacter(campaignId, characterId);
  await prisma.character.delete({ where: { id: characterId } });
  revalidatePath(`/campaigns/${campaignId}/roster`);
}

/** Links the player's character to its sheet on D&D Beyond (D&D campaigns)
 * or Pathbuilder (Pathfinder ones), and fills in the roster from it. Also
 * re-syncs an already-linked one. */
/** Builds are a few dozen KB; anything far bigger isn't one. */
const MAX_BROWSER_REPLY = 500_000;

/**
 * Links (or syncs) the player's own character to its sheet. `browserReply` is
 * what the player's browser got from the site, for sites that turn servers
 * away (Pathbuilder): it's only the player's own character details, which they
 * could type in by hand anyway. Without it, the server fetches the sheet.
 */
export async function linkCharacterSheet(campaignId: string, characterId: string, input: string, browserReply?: unknown) {
  const { character } = await requireOwnCharacter(campaignId, characterId);
  const { sheet, xp: xpRules } = await campaignTerms(campaignId);
  const site = SHEET_SITES[sheet.source];

  const url = String(input ?? "").trim().slice(0, 500);
  const sheetId = site.parseId(url);
  if (!sheetId) throw new UserError(site.badLink);

  await prisma.character.update({
    where: { id: characterId },
    data: { sheetSource: sheet.source, sheetUrl: url, sheetId, sheetSyncStatus: "PENDING" },
  });

  const fromBrowser =
    browserReply !== undefined && site.fromBrowser && JSON.stringify(browserReply).length <= MAX_BROWSER_REPLY
      ? site.fromBrowser(browserReply)
      : null;
  const result = fromBrowser?.status === "SUCCESS" || fromBrowser?.status === "PRIVATE" ? fromBrowser : await site.fetch(sheetId);
  if (result.status !== "SUCCESS") {
    await prisma.character.update({ where: { id: characterId }, data: { sheetSyncStatus: result.status } });
    revalidatePath(`/campaigns/${campaignId}/roster`);
    throw new UserError(result.status === "PRIVATE" ? site.private : site.failed);
  }

  await prisma.character.update({
    where: { id: characterId },
    data: {
      sheetSyncStatus: "SUCCESS",
      sheetLastSyncedAt: new Date(),
      sheetSnapshot: result.snapshot as Prisma.InputJsonValue,
      name: result.name ?? character.name,
      class: result.className ?? character.class,
      level: result.level ?? character.level,
      xp: xpAfterLevelChange(character.xp, character.level, result.level ?? character.level, xpRules),
      race: result.race ?? character.race,
      heritage: result.heritage ?? character.heritage,
      background: result.background ?? character.background,
      portraitUrl: result.portraitUrl ?? character.portraitUrl,
    },
  });
  revalidatePath(`/campaigns/${campaignId}/roster`);
}

/** Stops syncing. What was filled in stays, to edit by hand. */
export async function unlinkCharacterSheet(campaignId: string, characterId: string) {
  await requireOwnCharacter(campaignId, characterId);
  await prisma.character.update({
    where: { id: characterId },
    data: {
      sheetSource: null,
      sheetUrl: null,
      sheetId: null,
      sheetSyncStatus: "NOT_LINKED",
      sheetSnapshot: Prisma.JsonNull,
      sheetLastSyncedAt: null,
    },
  });
  revalidatePath(`/campaigns/${campaignId}/roster`);
}
