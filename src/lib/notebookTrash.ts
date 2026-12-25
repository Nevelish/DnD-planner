import "server-only";

import { prisma, prismaIncludingDeleted } from "@/lib/prisma";
import { UserError } from "@/lib/userError";
import { notebookImageUrl } from "@/lib/notebookImages";
import { recapExcerpt } from "@/lib/recap";

/** How long a deleted page or picture can be put back before it's gone for good. */
export const TRASH_DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;

export const purgeDate = (deletedAt: Date) => new Date(deletedAt.getTime() + TRASH_DAYS * DAY_MS);

/** Same limit as for making a page: a notebook never holds more than this. */
const MAX_PAGES_PER_NOTEBOOK = 500;

type NotebookWhere = { campaignId: string; kind: "DM" | "PERSONAL" | "PARTY"; ownerId?: string | null };

/**
 * Moves a page into the Trash: the row leaves the notebook (so search,
 * links and backlinks no longer find it) and is kept, whole, in
 * NotebookTrash under the same id. The caller has already checked the
 * person may delete it.
 */
export async function movePageToTrash(pageId: string, where: NotebookWhere, deletedById: string) {
  return prisma.$transaction(async (tx) => {
    const page = await tx.notebookPage.findFirst({
      where: { ...where, id: pageId },
      include: { revealedAs: { select: { id: true } } },
    });
    if (!page) throw new UserError("Page not found.");
    await tx.notebookTrash.create({
      data: {
        id: page.id,
        type: "PAGE",
        campaignId: page.campaignId,
        kind: page.kind,
        ownerId: page.ownerId,
        createdById: page.createdById,
        deletedById,
        createdAt: page.createdAt,
        size: Buffer.byteLength(page.content),
        title: page.title,
        content: page.content,
        pinned: page.pinned,
        pageUpdatedAt: page.updatedAt,
        sessionProposalId: page.sessionProposalId,
        revealedFromId: page.revealedFromId,
        revealedAt: page.revealedAt,
        revealedAsId: page.revealedAs?.id ?? null,
      },
    });
    await tx.notebookPage.delete({ where: { id: page.id } });
    return { sessionProposalId: page.sessionProposalId };
  });
}

/** Moves pictures into the Trash, bytes and all (copied inside the database).
 * Returns how many moved. */
export async function movePicturesToTrash(
  campaignId: string,
  ids: string[],
  kinds: ("DM" | "PERSONAL" | "PARTY")[],
  deletedById: string,
) {
  if (ids.length === 0) return 0;
  return prisma.$transaction(async (tx) => {
    const pictures = await tx.notebookImage.findMany({
      where: { id: { in: ids }, campaignId, kind: { in: kinds } },
      select: { id: true },
    });
    const found = pictures.map((p) => p.id);
    if (found.length === 0) return 0;
    await tx.$executeRaw`
      INSERT INTO "NotebookTrash" (id, type, "campaignId", kind, "ownerId", "createdById", "deletedById", "deletedAt", "createdAt", size, data, width, height)
      SELECT id, 'PICTURE', "campaignId", kind, "ownerId", "uploadedById", ${deletedById}, now(), "createdAt", size, data, width, height
      FROM "NotebookImage" WHERE id = ANY(${found})`;
    await tx.notebookImage.deleteMany({ where: { id: { in: found } } });
    return found.length;
  });
}

/**
 * Puts something back where it was, under its old id: pages that link to
 * it, and pages that show the picture, work again. A session's prep and a
 * revealed page's link to the DM's original are put back too, unless
 * something has taken their place in the meantime (a new prep page, a new
 * party copy); then it comes back as an ordinary page.
 */
export async function restoreFromTrash(itemId: string, campaignId: string) {
  return prisma.$transaction(async (tx) => {
    const item = await tx.notebookTrash.findFirst({
      where: { id: itemId, campaignId },
      select: {
        id: true,
        type: true,
        kind: true,
        ownerId: true,
        createdById: true,
        createdAt: true,
        title: true,
        content: true,
        pinned: true,
        sessionProposalId: true,
        revealedFromId: true,
        revealedAt: true,
        revealedAsId: true,
      },
    });
    if (!item) throw new UserError("That's no longer in the Trash.");

    if (item.type === "PICTURE") {
      await tx.$executeRaw`
        INSERT INTO "NotebookImage" (id, "campaignId", kind, "ownerId", "uploadedById", data, width, height, size, "createdAt")
        SELECT id, "campaignId", kind, "ownerId", "createdById", data, width, height, size, "createdAt"
        FROM "NotebookTrash" WHERE id = ${item.id}`;
      await tx.notebookTrash.delete({ where: { id: item.id } });
      return { type: "PICTURE" as const, kind: item.kind, sessionProposalId: null };
    }

    const notebook = { campaignId, kind: item.kind, ownerId: item.ownerId };
    if ((await tx.notebookPage.count({ where: notebook })) >= MAX_PAGES_PER_NOTEBOOK) {
      throw new UserError("That notebook is full. Delete some old pages first.");
    }
    const prepFree =
      !!item.sessionProposalId &&
      !!(await tx.sessionProposal.findFirst({ where: { id: item.sessionProposalId, campaignId }, select: { id: true } })) &&
      !(await tx.notebookPage.findUnique({ where: { sessionProposalId: item.sessionProposalId }, select: { id: true } }));
    const sourceFree =
      !!item.revealedFromId &&
      !!(await tx.notebookPage.findFirst({
        where: { id: item.revealedFromId, campaignId, kind: "DM" },
        select: { id: true },
      })) &&
      !(await tx.notebookPage.findUnique({ where: { revealedFromId: item.revealedFromId }, select: { id: true } }));

    await tx.notebookPage.create({
      data: {
        id: item.id,
        ...notebook,
        createdById: item.createdById,
        title: item.title,
        content: item.content,
        pinned: item.pinned,
        sessionProposalId: prepFree ? item.sessionProposalId : null,
        revealedFromId: sourceFree ? item.revealedFromId : null,
        revealedAt: sourceFree ? item.revealedAt : null,
        createdAt: item.createdAt,
      },
    });
    if (item.revealedAsId) {
      // The party's copy of this DM page, if it's still there and hasn't
      // been linked to another page since.
      await tx.notebookPage.updateMany({
        where: { id: item.revealedAsId, campaignId, kind: "PARTY", revealedFromId: null },
        data: { revealedFromId: item.id },
      });
    }
    await tx.notebookTrash.delete({ where: { id: item.id } });
    return { type: "PAGE" as const, kind: item.kind, sessionProposalId: prepFree ? item.sessionProposalId : null };
  });
}

/** Deletes for good whatever has been in a Trash for over 30 days: notebook
 * pages and pictures, and whole campaigns. Run by the background scheduler. */
export async function purgeOldTrash(now = new Date()) {
  const before = new Date(now.getTime() - TRASH_DAYS * DAY_MS);
  const { count } = await prismaIncludingDeleted.notebookTrash.deleteMany({ where: { deletedAt: { lt: before } } });
  if (count > 0) console.log(`[trash] deleted ${count} notebook item(s) for good after ${TRASH_DAYS} days`);
  const campaigns = await prismaIncludingDeleted.campaign.deleteMany({ where: { deletedAt: { lt: before } } });
  if (campaigns.count > 0) console.log(`[trash] deleted ${campaigns.count} campaign(s) for good after ${TRASH_DAYS} days`);
  return count + campaigns.count;
}

export type TrashEntry = {
  id: string;
  type: "PAGE" | "PICTURE";
  title: string;
  excerpt: string;
  /** For pictures: where its thumbnail is served from. */
  url: string | null;
  width: number | null;
  height: number | null;
  size: number;
  deletedAt: string;
  purgeAt: string;
  deletedBy: string | null;
  wasPrep: boolean;
  canDeleteForever: boolean;
};

const personName = (u: { name: string | null; email: string | null } | null) => (u ? (u.name ?? u.email) : null);

/**
 * What one person sees in the Trash: their own notebook's (the DM's
 * notebook for the DM, their private one for a player), the party
 * notebook's, and for the DM the pictures. Never another player's private
 * notebook, and never the DM's for a player: the same rule as the notebooks.
 */
export async function loadTrash(campaignId: string, viewer: { userId: string; isDM: boolean }) {
  const mine = viewer.isDM ? { kind: "DM" as const, ownerId: null } : { kind: "PERSONAL" as const, ownerId: viewer.userId };
  const rows = await prisma.notebookTrash.findMany({
    where: {
      campaignId,
      OR: [
        { type: "PAGE", ...mine },
        { type: "PAGE", kind: "PARTY" },
        ...(viewer.isDM ? [{ type: "PICTURE" as const, kind: { in: ["DM" as const, "PARTY" as const] } }] : []),
      ],
    },
    select: {
      id: true,
      type: true,
      kind: true,
      title: true,
      content: true,
      width: true,
      height: true,
      size: true,
      deletedAt: true,
      createdById: true,
      sessionProposalId: true,
      deletedBy: { select: { name: true, email: true } },
    },
    orderBy: { deletedAt: "desc" },
  });

  const entry = (r: (typeof rows)[number]): TrashEntry => ({
    id: r.id,
    type: r.type,
    title: r.type === "PAGE" ? r.title : `Picture, ${r.width}×${r.height}`,
    excerpt: r.type === "PAGE" ? recapExcerpt(r.content) : "",
    url: r.type === "PICTURE" ? `${notebookImageUrl(r.id)}?trash=1` : null,
    width: r.width,
    height: r.height,
    size: r.size,
    deletedAt: r.deletedAt.toISOString(),
    purgeAt: purgeDate(r.deletedAt).toISOString(),
    deletedBy: personName(r.deletedBy),
    wasPrep: !!r.sessionProposalId,
    // In the party notebook, the same rule as deleting: its author or the DM.
    canDeleteForever: r.kind !== "PARTY" || r.type === "PICTURE" || viewer.isDM || r.createdById === viewer.userId,
  });

  return {
    mine: rows.filter((r) => r.type === "PAGE" && r.kind !== "PARTY").map(entry),
    party: rows.filter((r) => r.type === "PAGE" && r.kind === "PARTY").map(entry),
    pictures: rows.filter((r) => r.type === "PICTURE").map(entry),
  };
}
