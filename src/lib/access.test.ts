import { describe, test } from "node:test";
import assert from "node:assert/strict";

import {
  canDeleteNotebookPage,
  canDeleteTrashItemForever,
  canEmptyTrashSection,
  canReadNotebook,
  canSeeSession,
  canSeeTrashItem,
  canSetInWorldDate,
  canChangeHeroPoints,
  canRemovePollOption,
  canVoteInPolls,
  myNotebook,
  notebookWhere,
  readableNotebooksWhere,
  sessionsWhere,
  trashSectionOf,
  trashWhere,
  type NotebookKind,
  type SessionStatus,
  type TrashSection,
  type TrashType,
  type Viewer,
} from "./access";

const dm: Viewer = { id: "m-dm", userId: "dm", role: "DM" };
const percy: Viewer = { id: "m-percy", userId: "percy", role: "PLAYER" };
const rin: Viewer = { id: "m-rin", userId: "rin", role: "PLAYER" };
const viewers = [dm, percy, rin];

/** Just enough of Prisma's filter language for the filters access.ts makes,
 * so each list filter can be checked against its yes/no rule. */
function evaluate(filter: Record<string, unknown>, row: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([key, condition]) => {
    if (key === "OR") return (condition as Record<string, unknown>[]).some((f) => evaluate(f, row));
    if (condition !== null && typeof condition === "object") {
      const c = condition as { not?: unknown; in?: unknown[] };
      if ("not" in c) return row[key] !== c.not;
      if ("in" in c) return c.in!.includes(row[key]);
      throw new Error(`evaluate: unsupported condition on ${key}`);
    }
    return row[key] === condition;
  });
}

// Every combination that can be stored: whose notebook, who wrote it.
const kinds: NotebookKind[] = ["DM", "PERSONAL", "PARTY"];
const people = ["dm", "percy", "rin"];
const pages = kinds.flatMap((kind) =>
  (kind === "PERSONAL" ? ["percy", "rin"] : [null]).flatMap((ownerId) =>
    people.map((createdById) => ({ kind, ownerId, createdById })),
  ),
);
const trashItems = (["PAGE", "PICTURE"] as TrashType[]).flatMap((type) => pages.map((p) => ({ type, ...p })));
const statuses: SessionStatus[] = ["DRAFT", "PROPOSED", "CONFIRMED", "COMPLETED", "CANCELLED"];

describe("lists and checks agree", () => {
  test("notebook pages", () => {
    for (const viewer of viewers) {
      for (const page of pages) {
        assert.equal(evaluate(readableNotebooksWhere(viewer), page), canReadNotebook(viewer, page), JSON.stringify({ viewer, page }));
      }
    }
  });

  test("the Trash, as a whole and by section", () => {
    for (const viewer of viewers) {
      for (const item of trashItems) {
        assert.equal(evaluate(trashWhere(viewer), item), canSeeTrashItem(viewer, item));
        for (const section of ["mine", "party", "pictures"] as TrashSection[]) {
          assert.equal(evaluate(trashWhere(viewer, section), item), trashSectionOf(viewer, item) === section);
        }
      }
    }
  });

  test("sessions", () => {
    for (const viewer of viewers) {
      for (const status of statuses) {
        assert.equal(evaluate(sessionsWhere(viewer), { status }), canSeeSession(viewer, { status }));
      }
    }
  });

  test("a notebook you can open is one you can read", () => {
    for (const viewer of viewers) {
      for (const name of ["mine", "party"] as const) {
        const pagesInIt = pages.filter((p) => evaluate(notebookWhere(viewer, name), p));
        assert.ok(pagesInIt.length > 0);
        for (const page of pagesInIt) assert.ok(canReadNotebook(viewer, page));
      }
    }
  });
});

describe("notebooks", () => {
  test("my notebook is the DM notebook for the DM, a private one for a player", () => {
    assert.deepEqual(myNotebook(dm), { kind: "DM", ownerId: null });
    assert.deepEqual(myNotebook(percy), { kind: "PERSONAL", ownerId: "percy" });
  });

  test("nobody reads another player's private notebook, the DM included", () => {
    const percysPage = { kind: "PERSONAL" as const, ownerId: "percy" };
    assert.ok(canReadNotebook(percy, percysPage));
    assert.ok(!canReadNotebook(rin, percysPage));
    assert.ok(!canReadNotebook(dm, percysPage));
  });

  test("players never read the DM notebook; everyone reads the party's", () => {
    assert.ok(!canReadNotebook(percy, { kind: "DM", ownerId: null }));
    for (const v of viewers) assert.ok(canReadNotebook(v, { kind: "PARTY", ownerId: null }));
  });

  test("party pages are deleted by their author or the DM", () => {
    const byRin = { kind: "PARTY" as const, ownerId: null, createdById: "rin" };
    assert.ok(canDeleteNotebookPage(rin, byRin));
    assert.ok(canDeleteNotebookPage(dm, byRin));
    assert.ok(!canDeleteNotebookPage(percy, byRin));
  });

  test("nothing you can't read can be deleted", () => {
    for (const viewer of viewers) {
      for (const page of pages) {
        if (!canReadNotebook(viewer, page)) assert.ok(!canDeleteNotebookPage(viewer, page));
      }
    }
  });
});

describe("the Trash", () => {
  test("pictures are the DM's; players never see them", () => {
    const picture = { type: "PICTURE" as const, kind: "PARTY" as const, ownerId: null };
    assert.equal(trashSectionOf(dm, picture), "pictures");
    assert.equal(trashSectionOf(percy, picture), null);
  });

  test("pages are in the Trash of the notebook they came from", () => {
    assert.equal(trashSectionOf(percy, { type: "PAGE", kind: "PERSONAL", ownerId: "percy" }), "mine");
    assert.equal(trashSectionOf(rin, { type: "PAGE", kind: "PERSONAL", ownerId: "percy" }), null);
    assert.equal(trashSectionOf(dm, { type: "PAGE", kind: "DM", ownerId: null }), "mine");
    assert.equal(trashSectionOf(percy, { type: "PAGE", kind: "PARTY", ownerId: null }), "party");
  });

  test("deleting for good follows deleting in the first place", () => {
    for (const viewer of viewers) {
      for (const item of trashItems.filter((i) => i.type === "PAGE")) {
        assert.equal(
          canDeleteTrashItemForever(viewer, item),
          canSeeTrashItem(viewer, item) && canDeleteNotebookPage(viewer, item),
        );
      }
    }
  });

  test("only the DM empties the party's section or the pictures", () => {
    assert.ok(canEmptyTrashSection(percy, "mine"));
    assert.ok(!canEmptyTrashSection(percy, "party"));
    assert.ok(!canEmptyTrashSection(percy, "pictures"));
    assert.ok(canEmptyTrashSection(dm, "party"));
  });
});

describe("sessions", () => {
  test("drafts are the DM's alone", () => {
    assert.ok(canSeeSession(dm, { status: "DRAFT" }));
    assert.ok(!canSeeSession(percy, { status: "DRAFT" }));
    assert.ok(canSeeSession(percy, { status: "PROPOSED" }));
  });

  test("in-world dates: the DM any time but cancelled, players once played", () => {
    const dmCan = statuses.filter((status) => canSetInWorldDate(dm, { status }));
    const playerCan = statuses.filter((status) => canSetInWorldDate(percy, { status }));
    assert.deepEqual(dmCan, ["DRAFT", "PROPOSED", "CONFIRMED", "COMPLETED"]);
    assert.deepEqual(playerCan, ["COMPLETED"]);
  });
});

describe("smaller rules", () => {
  test("Hero Points: the GM gives and takes, a player spends their own", () => {
    const percysCharacter = { memberId: percy.id };
    assert.ok(canChangeHeroPoints(dm, percysCharacter, 1));
    assert.ok(canChangeHeroPoints(dm, percysCharacter, -1));
    assert.ok(canChangeHeroPoints(percy, percysCharacter, -1));
    assert.ok(!canChangeHeroPoints(percy, percysCharacter, 1));
    assert.ok(!canChangeHeroPoints(rin, percysCharacter, -1));
  });

  test("polls: players vote; a player removes only the dates they added", () => {
    assert.ok(!canVoteInPolls(dm));
    assert.ok(canVoteInPolls(percy));
    assert.ok(canRemovePollOption(percy, { addedById: "percy" }));
    assert.ok(!canRemovePollOption(percy, { addedById: "rin" }));
    assert.ok(!canRemovePollOption(percy, { addedById: null }));
    assert.ok(canRemovePollOption(dm, { addedById: "rin" }));
  });
});
