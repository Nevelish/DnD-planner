"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { requireMember } from "@/lib/permissions";
import { squareWebp } from "@/lib/squarePicture";
import { UserError } from "@/lib/userError";

async function requireOwnCharacterId(campaignId: string, characterId: string) {
  const membership = await requireMember(campaignId);
  const character = await prisma.character.findUnique({
    where: { id: characterId },
    select: { memberId: true },
  });
  if (!character || character.memberId !== membership.id) {
    throw new UserError("You can only change your own character's picture.");
  }
}

/** Saves a picture for the player's own character, re-encoded on the server
 * (see squareWebp). It's shown instead of any picture synced from a sheet. */
export async function uploadCharacterPortrait(
  campaignId: string,
  characterId: string,
  formData: FormData,
) {
  await requireOwnCharacterId(campaignId, characterId);
  const data = await squareWebp(formData.get("portrait"));

  const now = new Date();
  await prisma.$transaction([
    prisma.characterPortrait.upsert({
      where: { characterId },
      create: { characterId, data },
      update: { data },
    }),
    prisma.character.update({ where: { id: characterId }, data: { portraitUpdatedAt: now } }),
  ]);
  revalidatePath(`/campaigns/${campaignId}/roster`);
}

export async function removeCharacterPortrait(campaignId: string, characterId: string) {
  await requireOwnCharacterId(campaignId, characterId);
  await prisma.$transaction([
    prisma.characterPortrait.deleteMany({ where: { characterId } }),
    prisma.character.update({ where: { id: characterId }, data: { portraitUpdatedAt: null } }),
  ]);
  revalidatePath(`/campaigns/${campaignId}/roster`);
}
