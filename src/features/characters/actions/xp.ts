"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { requireDM } from "@/lib/permissions";
import { campaignTerms } from "@/features/campaigns/terms";
import { notifyCampaignMembers } from "@/features/notifications/notifications";
import { UserError } from "@/lib/userError";
import { readXpAmount, xpAwardMessage } from "@/features/characters/xp";

/** The campaign's GM, in a game whose XP the planner tracks. */
async function requireXpGM(campaignId: string) {
  await requireDM(campaignId);
  const terms = await campaignTerms(campaignId);
  if (!terms.xp) throw new UserError(`XP isn't tracked for ${terms.label} campaigns.`);
  return { ...terms, xp: terms.xp };
}

/** The GM gives XP to some or all of the party, optionally for a played session. */
export async function awardXp(
  campaignId: string,
  input: { amount: number; reason?: string; sessionId?: string | null; characterIds: string[] },
) {
  const terms = await requireXpGM(campaignId);
  const checked = readXpAmount(input.amount);
  if ("error" in checked) throw new UserError(checked.error);
  const { amount } = checked;
  const reason = String(input.reason ?? "").trim().slice(0, 200) || null;

  let sessionId: string | null = null;
  if (input.sessionId) {
    const session = await prisma.sessionProposal.findFirst({
      where: { id: input.sessionId, campaignId, status: "COMPLETED" },
      select: { id: true },
    });
    if (!session) throw new UserError("That session isn't one this campaign has played.");
    sessionId = session.id;
  }

  const ids = [...new Set((input.characterIds ?? []).map(String))];
  const characters = await prisma.character.findMany({
    where: { id: { in: ids }, campaignId },
    select: { id: true, name: true, member: { select: { userId: true } } },
  });
  if (characters.length === 0) throw new UserError("Pick at least one character to give XP to.");

  const updated = await prisma.$transaction(async (tx) => {
    await tx.xpAward.create({
      data: { campaignId, amount, reason, sessionProposalId: sessionId, characters: { create: characters.map((c) => ({ characterId: c.id })) } },
    });
    await tx.character.updateMany({ where: { id: { in: characters.map((c) => c.id) } }, data: { xp: { increment: amount } } });
    return tx.character.findMany({
      where: { id: { in: characters.map((c) => c.id) } },
      select: { name: true, xp: true },
      orderBy: { createdAt: "asc" }, // as on the roster
    });
  });

  await notifyCampaignMembers(campaignId, {
    type: "XP_AWARDED",
    ...xpAwardMessage(amount, reason, updated, terms),
    link: `/campaigns/${campaignId}/roster`,
    onlyUserIds: characters.map((c) => c.member.userId),
  });
  revalidatePath(`/campaigns/${campaignId}/roster`);
}

/** Takes back an award given by mistake (never below 0 XP). */
export async function undoXpAward(campaignId: string, awardId: string) {
  await requireXpGM(campaignId);
  const award = await prisma.xpAward.findFirst({
    where: { id: awardId, campaignId },
    select: { id: true, amount: true, characters: { select: { characterId: true } } },
  });
  if (!award) throw new UserError("That XP award is already gone.");

  const ids = award.characters.map((c) => c.characterId);
  await prisma.$transaction([
    ...(ids.length
      ? [prisma.$executeRaw`UPDATE "Character" SET xp = GREATEST(xp - ${award.amount}, 0) WHERE id IN (${Prisma.join(ids)})`]
      : []),
    prisma.xpAward.delete({ where: { id: award.id } }),
  ]);
  revalidatePath(`/campaigns/${campaignId}/roster`);
}
