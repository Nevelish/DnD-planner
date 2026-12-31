/**
 * Who can see and change what, in one place.
 *
 * Every rule here is plain data and plain functions (no database, no
 * session), so pages, actions, API routes and the Discord bot all ask the
 * same question the same way, and the rules can be tested in milliseconds
 * (access.test.ts).
 *
 * Where a rule decides both "may I open this one?" and "which of these may I
 * list?", it's written once, as a list of shapes, and both answers come from
 * it: `canX` checks one row against the shapes, `xWhere` turns the same
 * shapes into a Prisma filter. That way a page that shows a list and the
 * action behind its buttons can't disagree.
 *
 * Signing in and loading the membership stay in lib/permissions.ts; a
 * CampaignMember is already a `Viewer`.
 */

export type Role = "DM" | "PLAYER";
/** Someone in a campaign: a CampaignMember row will do. `id` is the membership's. */
export type Viewer = { id: string; userId: string; role: Role };

export const isGM = (viewer: Pick<Viewer, "role">) => viewer.role === "DM";

// ---------------------------------------------------------------------------
// Shapes: equality on a few columns. A row matches a shape if it has the same
// value in every column the shape names.

type Shape = Record<string, string | null>;

function matches(row: Record<string, unknown>, shapes: readonly Shape[]) {
  return shapes.some((shape) => Object.entries(shape).every(([key, value]) => row[key] === value));
}

/** The same shapes as a Prisma filter. No shapes at all matches nothing. */
function where<S extends Shape>(shapes: readonly S[]): { OR: S[] } {
  return { OR: shapes.map((s) => ({ ...s })) };
}

// ---------------------------------------------------------------------------
// Notebooks: the DM's, each player's private one, and the party's.

export type NotebookKind = "DM" | "PERSONAL" | "PARTY";
export type NotebookName = "mine" | "party";
type NotebookShape = { kind: NotebookKind; ownerId?: string | null };

/** "My notebook": the DM notebook for the DM, your private one for a player. */
export function myNotebook(viewer: Pick<Viewer, "userId" | "role">) {
  return isGM(viewer)
    ? ({ kind: "DM", ownerId: null } as const)
    : ({ kind: "PERSONAL", ownerId: viewer.userId } as const);
}

/** One notebook by name, as the filter its pages are read and written with. */
export function notebookWhere(viewer: Pick<Viewer, "userId" | "role">, name: NotebookName) {
  return name === "party" ? ({ kind: "PARTY" } as const) : myNotebook(viewer);
}

/** The notebooks you can read: your own and the party's. Nobody reads
 * another player's private notebook, the DM included. */
function readableNotebooks(viewer: Pick<Viewer, "userId" | "role">): NotebookShape[] {
  return [myNotebook(viewer), { kind: "PARTY" }];
}

export function canReadNotebook(
  viewer: Pick<Viewer, "userId" | "role">,
  page: { kind: NotebookKind; ownerId: string | null },
) {
  return matches(page, readableNotebooks(viewer));
}

export function readableNotebooksWhere(viewer: Pick<Viewer, "userId" | "role">) {
  return where(readableNotebooks(viewer));
}

/** Deleting a page: anything in your own notebook; in the party notebook,
 * only a page you made, or any page for the DM. */
export function canDeleteNotebookPage(
  viewer: Pick<Viewer, "userId" | "role">,
  page: { kind: NotebookKind; ownerId: string | null; createdById: string | null },
) {
  if (!canReadNotebook(viewer, page)) return false;
  return page.kind !== "PARTY" || isGM(viewer) || page.createdById === viewer.userId;
}

/** A picture in a notebook is seen by whoever can read that notebook. */
export const canSeeNotebookPicture = canReadNotebook;

// ---------------------------------------------------------------------------
// The notebook Trash. Pages go to the Trash of the notebook they were in;
// pictures are the DM's to manage (only the DM deletes them).

export type TrashType = "PAGE" | "PICTURE";
export type TrashSection = "mine" | "party" | "pictures";
type TrashShape = { type: TrashType; kind: NotebookKind; ownerId?: string | null };

function trashSection(viewer: Pick<Viewer, "userId" | "role">, section: TrashSection): TrashShape[] {
  switch (section) {
    case "mine":
      return [{ type: "PAGE", ...myNotebook(viewer) }];
    case "party":
      return [{ type: "PAGE", kind: "PARTY" }];
    case "pictures":
      return isGM(viewer)
        ? [
            { type: "PICTURE", kind: "DM" },
            { type: "PICTURE", kind: "PARTY" },
          ]
        : [];
  }
}

const TRASH_SECTIONS: TrashSection[] = ["mine", "party", "pictures"];

/** Which section of your Trash a row belongs in, or null if it isn't yours to see. */
export function trashSectionOf(
  viewer: Pick<Viewer, "userId" | "role">,
  item: { type: TrashType; kind: NotebookKind; ownerId: string | null },
): TrashSection | null {
  return TRASH_SECTIONS.find((s) => matches(item, trashSection(viewer, s))) ?? null;
}

export function canSeeTrashItem(
  viewer: Pick<Viewer, "userId" | "role">,
  item: { type: TrashType; kind: NotebookKind; ownerId: string | null },
) {
  return trashSectionOf(viewer, item) !== null;
}

/** Everything in your Trash, or one section of it. */
export function trashWhere(viewer: Pick<Viewer, "userId" | "role">, section?: TrashSection) {
  return where(section ? trashSection(viewer, section) : TRASH_SECTIONS.flatMap((s) => trashSection(viewer, s)));
}

/** Anyone who can see something in the Trash can put it back (that never
 * loses anything). Deleting it for good follows the rule for deleting it in
 * the first place. */
export function canDeleteTrashItemForever(
  viewer: Pick<Viewer, "userId" | "role">,
  item: { type: TrashType; kind: NotebookKind; ownerId: string | null; createdById: string | null },
) {
  if (!canSeeTrashItem(viewer, item)) return false;
  return item.type === "PICTURE" || canDeleteNotebookPage(viewer, item);
}

/** Emptying a whole section: your own notebook's, or (the DM) any. */
export function canEmptyTrashSection(viewer: Pick<Viewer, "role">, section: TrashSection) {
  return section === "mine" || isGM(viewer);
}

// ---------------------------------------------------------------------------
// Sessions. Drafts (from a repeating schedule, before the DM publishes them)
// are the DM's alone.

export type SessionStatus = "DRAFT" | "PROPOSED" | "CONFIRMED" | "COMPLETED" | "CANCELLED";

export function canSeeSession(viewer: Pick<Viewer, "role">, session: { status: SessionStatus }) {
  return isGM(viewer) || session.status !== "DRAFT";
}

export function sessionsWhere(viewer: Pick<Viewer, "role">) {
  return isGM(viewer) ? {} : { status: { not: "DRAFT" as const } };
}

/** The in-world date: the DM any time (except on a cancelled session),
 * players once the session's been played. */
export function canSetInWorldDate(viewer: Pick<Viewer, "role">, session: { status: SessionStatus }) {
  if (!canSeeSession(viewer, session)) return false;
  return isGM(viewer) ? session.status !== "CANCELLED" : session.status === "COMPLETED";
}

// ---------------------------------------------------------------------------
// Smaller rules.

/** Your own character: the one on your membership. */
export function ownsCharacter(viewer: Pick<Viewer, "id">, character: { memberId: string }) {
  return character.memberId === viewer.id;
}

/** Hero Points: the GM gives and takes them; a player can spend their own. */
export function canChangeHeroPoints(viewer: Viewer, character: { memberId: string }, delta: 1 | -1) {
  return isGM(viewer) || (ownsCharacter(viewer, character) && delta === -1);
}

/** Only players vote in date polls: the dates on offer are the DM's. */
export const canVoteInPolls = (viewer: Pick<Viewer, "role">) => !isGM(viewer);

/** A date in a poll: the DM can remove any, a player the ones they added. */
export function canRemovePollOption(viewer: Pick<Viewer, "userId" | "role">, option: { addedById: string | null }) {
  return isGM(viewer) || option.addedById === viewer.userId;
}

/** Lines and veils: the DM can remove any entry, a player their own. */
export function removableSafetyEntriesWhere(viewer: Pick<Viewer, "userId" | "role">) {
  return isGM(viewer) ? {} : { authorId: viewer.userId };
}

/** A campaign belongs to the person who made it: only they delete it, or put
 * it back from the Trash. */
export function ownsCampaign(userId: string, campaign: { ownerId: string }) {
  return campaign.ownerId === userId;
}
