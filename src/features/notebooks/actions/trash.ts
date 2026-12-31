"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { requireMember } from "@/lib/permissions";
import { canDeleteTrashItemForever, canEmptyTrashSection, canSeeTrashItem, trashWhere } from "@/lib/access";
import { restoreFromTrash } from "@/features/notebooks/trash";
import { UserError } from "@/lib/userError";
import { campaignTerms } from "@/features/campaigns/terms";

/**
 * Finds a Trash item only if this person may see it (lib/access.ts).
 * Anything else is "not found", the same as for the notebooks themselves.
 */
async function findVisibleItem(campaignId: string, itemId: string) {
  const viewer = await requireMember(campaignId);
  const item = await prisma.notebookTrash.findFirst({
    where: { id: String(itemId), campaignId },
    select: { id: true, type: true, kind: true, ownerId: true, createdById: true },
  });
  if (!item || !canSeeTrashItem(viewer, item)) throw new UserError("That's no longer in the Trash.");
  return { item, viewer };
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
  const { item, viewer } = await findVisibleItem(campaignId, itemId);
  if (!canDeleteTrashItemForever(viewer, item)) {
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
  const viewer = await requireMember(campaignId);
  if (!canEmptyTrashSection(viewer, which)) {
    throw new UserError(`Only the ${(await campaignTerms(campaignId)).gm} can empty that part of the Trash.`);
  }
  const where = { campaignId, ...trashWhere(viewer, which) };
  const { count } = await prisma.notebookTrash.deleteMany({ where });
  revalidateTrash(campaignId);
  return { deleted: count };
}
