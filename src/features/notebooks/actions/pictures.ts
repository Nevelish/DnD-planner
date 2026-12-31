"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { requireDM } from "@/lib/permissions";
import { loadPictureInventory } from "@/features/notebooks/pictures";
import { movePicturesToTrash } from "@/features/notebooks/trash";
import { UserError } from "@/lib/userError";

const picturesPath = (campaignId: string) => `/campaigns/${campaignId}/notes/pictures`;

/** The DM removes a picture from their notebook or the party notebook: it
 * goes to the Trash, where it can be put back for 30 days. Players' private
 * pictures can't be removed this way. */
export async function deleteNotebookImage(campaignId: string, imageId: string) {
  const dm = await requireDM(campaignId);
  const count = await movePicturesToTrash(campaignId, [imageId], ["DM", "PARTY"], dm.userId);
  if (count === 0) throw new UserError("That picture was already removed.");
  revalidatePictures(campaignId);
}

function revalidatePictures(campaignId: string) {
  revalidatePath(picturesPath(campaignId));
  revalidatePath(`/campaigns/${campaignId}/notes/trash`);
}

/** Clears out every picture in the DM's and party notebooks that no page
 * uses any more, including players' private pages. Returns how many were
 * removed. */
export async function deleteUnusedNotebookImages(campaignId: string) {
  const dm = await requireDM(campaignId);
  const { pictures } = await loadPictureInventory(campaignId);
  // A page in the Trash still counts as using its pictures, so putting the
  // page back brings them back too.
  const trashedPages = await prisma.notebookTrash.findMany({
    where: { campaignId, type: "PAGE", content: { contains: "/api/notebook-images/" } },
    select: { content: true },
  });
  const unused = pictures
    .filter((p) => p.usedOn.length === 0 && !p.usedPrivately)
    .filter((p) => !trashedPages.some((page) => page.content.includes(p.url)))
    .map((p) => p.id);
  const count = await movePicturesToTrash(campaignId, unused, ["DM", "PARTY"], dm.userId);
  revalidatePictures(campaignId);
  return { removed: count };
}
