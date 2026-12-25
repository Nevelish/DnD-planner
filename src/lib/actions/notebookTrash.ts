"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { requireMember } from "@/lib/permissions";
import { restoreFromTrash } from "@/lib/notebookTrash";
import { UserError } from "@/lib/userError";
import { campaignTerms } from "@/lib/campaignTerms";

/**
 * Finds a Trash item only if this person may see it: their own notebook's
 * (the DM's notebook for the DM, their private one for a player), the party
 * notebook's, and the pictures for the DM. Anything else is "not found",
 * the same as for the notebooks themselves.
 */
async function findVisibleItem(campaignId: string, itemId: string) {
  const membership = await requireMember(campaignId);
  const isDM = membership.role === "DM";
  const userId = membership.userId;
  const item = await prisma.notebookTrash.findFirst({
    where: { id: String(itemId), campaignId },
    select: { id: true, type: true, kind: true, ownerId: true, createdById: true },
  });
  const visible =
    !!item &&
    (item.type === "PICTURE"
      ? item.kind === "PERSONAL"
        ? item.ownerId === userId
        : isDM
      : item.kind === "PARTY" ||
        (item.kind === "DM" && isDM) ||
        (item.kind === "PERSONAL" && item.ownerId === userId));
  if (!item || !visible) throw new UserError("That's no longer in the Trash.");
  return { item, isDM, userId };
}

function revalidateTrash(campaignId: string, sessionProposalId?: string | null) {
  revalidatePath(`/campaigns/${campaignId}/notes`, "layout");
  if (sessionProposalId) revalidatePath(`/campaigns/${campaignId}/sessions/${sessionProposalId}`);
}

/** Puts a page or picture back where it was. Anyone who can see it in the
 * Trash can (putting something back never loses anything). */
export async function restoreTrashItem(campaignId: string, itemId: string) {
  const { item } = await findVisibleItem(campaignId, itemId);
  const restored = await restoreFromTrash(item.id, campaignId);
  revalidateTrash(campaignId, restored.sessionProposalId);
  const base = `/campaigns/${campaignId}/notes`;
  return {
    href:
      restored.type === "PICTURE"
        ? `${base}/pictures`
        : `${base}${restored.kind === "PARTY" ? "/party" : ""}?page=${item.id}`,
  };
}

/** Deletes one thing in the Trash for good. In the party notebook only the
 * page's author or the DM can, as for deleting it in the first place. */
export async function deleteTrashItemForever(campaignId: string, itemId: string) {
  const { item, isDM, userId } = await findVisibleItem(campaignId, itemId);
  if (item.type === "PAGE" && item.kind === "PARTY" && !isDM && item.createdById !== userId) {
    throw new UserError(
      `Only the person who made this page, or the ${(await campaignTerms(campaignId)).gm}, can delete it for good.`,
    );
  }
  await prisma.notebookTrash.delete({ where: { id: item.id } });
  revalidateTrash(campaignId);
}

const sectionSchema = z.enum(["mine", "party", "pictures"]);

/** Empties one part of the Trash for good: your own notebook's, or (for the
 * DM) the party notebook's or the pictures. */
export async function emptyTrash(campaignId: string, section: "mine" | "party" | "pictures") {
  const which = sectionSchema.parse(section);
  const membership = await requireMember(campaignId);
  const isDM = membership.role === "DM";
  if (which !== "mine" && !isDM) {
    throw new UserError(`Only the ${(await campaignTerms(campaignId)).gm} can empty that part of the Trash.`);
  }
  const where =
    which === "pictures"
      ? { campaignId, type: "PICTURE" as const, kind: { in: ["DM" as const, "PARTY" as const] } }
      : which === "party"
        ? { campaignId, type: "PAGE" as const, kind: "PARTY" as const }
        : isDM
          ? { campaignId, type: "PAGE" as const, kind: "DM" as const }
          : { campaignId, type: "PAGE" as const, kind: "PERSONAL" as const, ownerId: membership.userId };
  const { count } = await prisma.notebookTrash.deleteMany({ where });
  revalidateTrash(campaignId);
  return { deleted: count };
}
