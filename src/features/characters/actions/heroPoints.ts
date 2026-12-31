"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { requireDM, requireMember } from "@/lib/permissions";
import { campaignTerms } from "@/features/campaigns/terms";
import { UserError } from "@/lib/userError";
import { canChangeHeroPoints } from "@/lib/access";

/** Pathfinder's limit. */
const MAX_HERO_POINTS = 3;

async function requireHeroPoints(campaignId: string) {
  const terms = await campaignTerms(campaignId);
  if (!terms.heroPoints) throw new UserError("Hero Points are only for Pathfinder campaigns.");
  return terms;
}

/**
 * +1 or -1 Hero Point. The GM gives and takes them for any character; a
 * player can spend their own.
 */
export async function changeHeroPoints(campaignId: string, characterId: string, delta: number) {
  const membership = await requireMember(campaignId);
  const { gm } = await requireHeroPoints(campaignId);
  if (delta !== 1 && delta !== -1) throw new UserError("Hero Points change one at a time.");

  const character = await prisma.character.findFirst({ where: { id: characterId, campaignId } });
  if (!character) throw new UserError("That character isn't in this campaign.");
  if (!canChangeHeroPoints(membership, character, delta)) {
    throw new UserError(`Only the ${gm} gives Hero Points. You can spend your own.`);
  }

  // Only if it stays within 0-3, checked in the same statement.
  const { count } = await prisma.character.updateMany({
    where: { id: characterId, heroPoints: delta > 0 ? { lt: MAX_HERO_POINTS } : { gt: 0 } },
    data: { heroPoints: { increment: delta } },
  });
  if (count === 0) {
    throw new UserError(delta > 0 ? `A character can have at most ${MAX_HERO_POINTS} Hero Points.` : "No Hero Points left to spend.");
  }
  revalidatePath(`/campaigns/${campaignId}/roster`);
}

/** The start of a session: everyone has 1 Hero Point, and unspent ones from last time are gone. */
export async function startSessionHeroPoints(campaignId: string) {
  await requireDM(campaignId);
  await requireHeroPoints(campaignId);
  await prisma.character.updateMany({ where: { campaignId }, data: { heroPoints: 1 } });
  revalidatePath(`/campaigns/${campaignId}/roster`);
}
