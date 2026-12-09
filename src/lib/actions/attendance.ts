"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { requireDM } from "@/lib/permissions";
import { UserError } from "@/lib/userError";

/**
 * The DM ticks who actually came to a session. Replaces any earlier list;
 * from then on attendance and stats go by this rather than the "I'm in"
 * answers. Allowed once the session has started.
 */
export async function recordAttendance(
  campaignId: string,
  proposalId: string,
  memberIds: unknown,
) {
  await requireDM(campaignId);
  if (
    !Array.isArray(memberIds) ||
    memberIds.length > 500 ||
    !memberIds.every((id) => typeof id === "string")
  ) {
    throw new UserError(
      "That list didn't come through. Reload the page and try again.",
    );
  }
  const ids = [...new Set(memberIds as string[])];

  const session = await prisma.sessionProposal.findFirst({
    where: { id: proposalId, campaignId },
    select: { status: true, startsAt: true },
  });
  if (!session) throw new UserError("Session not found.");
  if (session.status === "CANCELLED" || session.status === "DRAFT") {
    throw new UserError("That session wasn't played.");
  }
  if (session.startsAt > new Date()) {
    throw new UserError("You can tick who came once the session has started.");
  }

  const players = await prisma.campaignMember.count({
    where: { campaignId, role: "PLAYER", id: { in: ids } },
  });
  if (players !== ids.length) {
    throw new UserError(
      "Someone on that list isn't a player here any more. Reload the page and try again.",
    );
  }

  await prisma.$transaction([
    prisma.sessionAttendance.deleteMany({
      where: { sessionProposalId: proposalId },
    }),
    prisma.sessionAttendance.createMany({
      data: ids.map((memberId) => ({
        sessionProposalId: proposalId,
        memberId,
      })),
    }),
    prisma.sessionProposal.update({
      where: { id: proposalId },
      data: { attendanceTakenAt: new Date() },
    }),
  ]);

  revalidatePath(`/campaigns/${campaignId}/sessions/${proposalId}`);
  revalidatePath(`/campaigns/${campaignId}/members`);
  revalidatePath(`/campaigns/${campaignId}/stats`);
}
