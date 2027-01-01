import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

import {
  DM,
  PLAYER1,
  PLAYER2,
  campaignId,
  fetchHtml,
  go,
  login,
  resetDatabase,
  sql,
  tamper,
  userId,
  confirmDialog,
} from "./support";

/**
 * The notebooks' Trash: deleting a page or picture moves it there for 30
 * days, where it can be put back (same id, so links and pictures work
 * again) or deleted for good. Who sees what follows the notebooks: nobody
 * sees another player's private Trash, and players never see the DM's.
 */
test.describe.configure({ mode: "serial" });

let cid: string, notes: string, party: string, trash: string;
let dm: Page, p1: Page, p2: Page;

const inTrash = (id: string) => sql(`SELECT count(*) FROM "NotebookTrash" WHERE id = '${id}'`);
const inNotebook = (id: string) => sql(`SELECT count(*) FROM "DmPage" WHERE id = '${id}'`);
const trashItem = (page: Page, title: string) => page.getByRole("listitem", { name: title, exact: true });

function addPage(id: string, kind: "DM" | "PERSONAL" | "PARTY", owner: string | null, author: string, title: string, content: string) {
  sql(`INSERT INTO "DmPage" (id, "campaignId", kind, "ownerId", "createdById", title, content, "updatedAt")
       VALUES ('${id}', '${cid}', '${kind}', ${owner ? `'${owner}'` : "NULL"}, '${author}', '${title}', '${content}', now())`);
}

async function deletePage(page: Page, url: string, title: string) {
  await go(page, url);
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(`“${title}” moved to the Trash.`)).toBeVisible();
}

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  notes = `/campaigns/${cid}/notes`;
  party = `${notes}/party`;
  trash = `${notes}/trash`;
  const [dmId, p1Id, p2Id] = [userId(DM), userId(PLAYER1), userId(PLAYER2)];
  addPage("p1secret", "PERSONAL", p1Id, p1Id, "Percy secret", "Percy owes the thieves guild 500gp.");
  addPage("p1index", "PERSONAL", p1Id, p1Id, "Percy index", "See [[Percy secret]].");
  addPage("p2own", "PERSONAL", p2Id, p2Id, "Rin scratch", "Rin scratch notes.");
  addPage("dmplot", "DM", null, dmId, "Twist", "The mayor is the lich.");
  addPage("partyloot", "PARTY", null, p2Id, "Loot", "300gp and a strange key.");
  [dm, p1, p2] = await Promise.all([login(browser, DM), login(browser, PLAYER1), login(browser, PLAYER2)]);
});

test.afterAll(async () => {
  await Promise.all([dm, p1, p2].map((page) => page?.context().close()));
});

test("Undo puts a deleted page straight back, links and all", async () => {
  await deletePage(p1, `${notes}?page=p1secret`, "Percy secret");
  expect(inNotebook("p1secret")).toBe("0");
  expect(inTrash("p1secret")).toBe("1");

  await p1.getByRole("button", { name: "Undo" }).click();
  await expect(p1.getByText("Page put back.")).toBeVisible();
  await p1.waitForURL(/page=p1secret/);
  expect(inNotebook("p1secret")).toBe("1");
  expect(inTrash("p1secret")).toBe("0");

  // The link from another page finds it again.
  await go(p1, `${notes}?page=p1index`);
  const link = p1.getByRole("tabpanel", { name: "Preview" }).getByRole("link", { name: "Percy secret" });
  await expect(link).toHaveAttribute("href", `${notes}?page=p1secret`);
  await link.click();
  await p1.waitForURL(/page=p1secret/);
});

test("the Trash lists it with the date it goes for good, and Put back restores it", async () => {
  await deletePage(p1, `${notes}?page=p1secret`, "Percy secret");
  await go(p1, trash);
  await expect(p1.getByRole("navigation", { name: "Notebooks" }).getByRole("link", { name: "Trash" })).toHaveAttribute("aria-current", "page");
  const item = trashItem(p1, "Percy secret");
  await expect(item).toContainText("Percy owes the thieves guild");
  await expect(item).toContainText("Deleted by Percy Player on");
  await expect(item).toContainText("Gone for good on");

  await item.getByRole("button", { name: "Put back" }).click();
  await expect(p1.getByText("“Percy secret” put back.")).toBeVisible();
  await expect(item).toHaveCount(0);
  expect(inNotebook("p1secret")).toBe("1");
});

test("nobody sees another player's Trash, and players never see the DM's", async () => {
  await deletePage(p1, `${notes}?page=p1secret`, "Percy secret");
  await deletePage(dm, `${notes}?page=dmplot`, "Twist");

  for (const page of [dm, p2]) {
    const html = await fetchHtml(page, trash);
    expect(html).not.toContain("Percy secret");
    expect(html).not.toContain("thieves guild");
  }
  for (const page of [p1, p2]) {
    const html = await fetchHtml(page, trash);
    expect(html).not.toContain("The mayor is the lich");
  }
  await go(dm, trash);
  await expect(trashItem(dm, "Twist")).toBeVisible();
});

test("forged requests can't put back or delete someone else's Trash", async () => {
  await deletePage(p2, `${notes}?page=p2own`, "Rin scratch");
  await go(p2, trash);
  const own = trashItem(p2, "Rin scratch");

  expect(await tamper(p2, "p2own", "p1secret", () => own.getByRole("button", { name: "Put back" }).click())).toBe(true);
  await expect(p2.getByText("That's no longer in the Trash.")).toBeVisible();
  expect(inTrash("p1secret")).toBe("1");
  expect(inNotebook("p1secret")).toBe("0");

  await go(p2, trash);
  expect(
    await tamper(p2, "p2own", "dmplot", async () => {
    await trashItem(p2, "Rin scratch").getByRole("button", { name: "Delete for good" }).click();
    await confirmDialog(p2, "Delete for good");
  }),
  ).toBe(true);
  expect(inTrash("dmplot")).toBe("1");
  expect(inTrash("p2own")).toBe("1");
});

test("in the party Trash anyone can put a page back, but only its author or the DM can delete it for good", async () => {
  await deletePage(p2, `${party}?page=partyloot`, "Loot");

  await go(p1, trash);
  const item = trashItem(p1, "Loot");
  await expect(item).toBeVisible();
  await expect(item.getByRole("button", { name: "Delete for good" })).toHaveCount(0);
  await expect(p1.getByRole("region", { name: "Party notebook Trash" }).getByRole("button", { name: "Empty" })).toHaveCount(0);

  // Player 1 replays deleting their own page for good with the party page's id.
  expect(await tamper(p1, "p1secret", "partyloot", async () => {
    await trashItem(p1, "Percy secret").getByRole("button", { name: "Delete for good" }).click();
    await confirmDialog(p1, "Delete for good");
  })).toBe(true);
  await expect(p1.getByText("Only the person who made this page, or the DM, can delete it for good.")).toBeVisible();
  expect(inTrash("partyloot")).toBe("1");
  expect(inTrash("p1secret")).toBe("1");

  await go(p1, trash);
  await trashItem(p1, "Loot").getByRole("button", { name: "Put back" }).click();
  await expect(p1.getByText("“Loot” put back.")).toBeVisible();
  expect(inNotebook("partyloot")).toBe("1");
});

test("emptying deletes for good only that part of the Trash", async () => {
  await go(p1, trash);
  await p1.getByRole("region", { name: "My notebook Trash" }).getByRole("button", { name: "Empty" }).click();
  await confirmDialog(p1, "Empty Trash");
  await expect(p1.getByText("1 item deleted for good.")).toBeVisible();
  expect(inTrash("p1secret")).toBe("0");
  expect(inTrash("p2own")).toBe("1");
  expect(inTrash("dmplot")).toBe("1");
});

test("session prep goes back to its session, unless the session has new prep by then", async () => {
  const sessionId = sql(`SELECT id FROM "SessionProposal" LIMIT 1`);
  sql(`INSERT INTO "DmPage" (id, "campaignId", kind, "createdById", title, content, "sessionProposalId", "updatedAt")
       VALUES ('prep1', '${cid}', 'DM', '${userId(DM)}', 'Prep: Session 1', 'Goblins at the gate.', '${sessionId}', now())`);

  await deletePage(dm, `${notes}?page=prep1`, "Session 1: Into the Dungeon");
  await go(dm, trash);
  await expect(trashItem(dm, "Prep: Session 1")).toContainText("Session prep");
  await trashItem(dm, "Prep: Session 1").getByRole("button", { name: "Put back" }).click();
  await expect(dm.getByText("“Prep: Session 1” put back.")).toBeVisible();
  expect(sql(`SELECT "sessionProposalId" FROM "DmPage" WHERE id = 'prep1'`)).toBe(sessionId);

  // Deleted again, and the session gets new prep in the meantime: it comes back as a plain page.
  await deletePage(dm, `${notes}?page=prep1`, "Session 1: Into the Dungeon");
  sql(`INSERT INTO "DmPage" (id, "campaignId", kind, "createdById", title, content, "sessionProposalId", "updatedAt")
       VALUES ('prep2', '${cid}', 'DM', '${userId(DM)}', 'Prep: Session 1', 'New prep.', '${sessionId}', now())`);
  await go(dm, trash);
  await trashItem(dm, "Prep: Session 1").getByRole("button", { name: "Put back" }).click();
  await expect(dm.getByText("“Prep: Session 1” put back.")).toBeVisible();
  expect(sql(`SELECT coalesce("sessionProposalId", '-') FROM "DmPage" WHERE id = 'prep1'`)).toBe("-");
  expect(sql(`SELECT "sessionProposalId" FROM "DmPage" WHERE id = 'prep2'`)).toBe(sessionId);
});

test("a revealed page and the party's copy are linked again when the original comes back", async () => {
  addPage("temple", "DM", null, userId(DM), "Temple", "The temple of Asmodeus.");
  sql(`INSERT INTO "DmPage" (id, "campaignId", kind, "createdById", title, content, "revealedFromId", "revealedAt", "updatedAt")
       VALUES ('templecopy', '${cid}', 'PARTY', '${userId(DM)}', 'Temple', 'A temple.', 'temple', now(), now())`);

  await deletePage(dm, `${notes}?page=temple`, "Temple");
  expect(sql(`SELECT coalesce("revealedFromId", '-') FROM "DmPage" WHERE id = 'templecopy'`)).toBe("-");
  await go(dm, trash);
  await trashItem(dm, "Temple").getByRole("button", { name: "Put back" }).click();
  await expect(dm.getByText("“Temple” put back.")).toBeVisible();
  expect(sql(`SELECT "revealedFromId" FROM "DmPage" WHERE id = 'templecopy'`)).toBe("temple");
});

test.describe("pictures", () => {
  let url: string, id: string;

  test.beforeAll(async () => {
    const buffer = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#c84" } }).png().toBuffer();
    const response = await dm.context().request.post("/api/notebook-images", {
      multipart: { campaignId: cid, notebook: "party", image: { name: "map.png", mimeType: "image/png", buffer } },
    });
    url = (await response.json()).url as string;
    id = url.split("/").pop()!;
    sql(`UPDATE "DmPage" SET content = content || E'\\n![map](${url})' WHERE id = 'partyloot'`);
  });

  const status = async (page: Page, path: string) => (await page.context().request.get(path)).status();

  test("a deleted picture stops showing, waits in the DM's Trash, and comes back", async () => {
    await go(dm, `${notes}/pictures`);
    await dm.getByRole("list", { name: "Pictures" }).getByRole("listitem").filter({ has: dm.locator(`img[src="${url}"]`) })
      .getByRole("button", { name: /^Delete/ }).click();
      await confirmDialog(dm, "Move to Trash");
    await expect(dm.getByText("Picture moved to the Trash.")).toBeVisible();
    expect(sql(`SELECT count(*) FROM "NotebookImage" WHERE id = '${id}'`)).toBe("0");

    // Gone from the pages that showed it, for everyone.
    expect(await status(p1, url)).toBe(404);
    expect(await status(dm, url)).toBe(404);
    // Its thumbnail in the Trash is the DM's alone.
    expect(await status(dm, `${url}?trash=1`)).toBe(200);
    expect(await status(p1, `${url}?trash=1`)).toBe(404);
    expect(await fetchHtml(p1, trash)).not.toContain(id);

    // Still counted in the storage used.
    await go(dm, `${notes}/pictures`);
    await expect(dm.getByText(/in the Trash, until it's emptied or 30 days pass/)).toBeVisible();

    await go(dm, trash);
    const item = dm.getByRole("region", { name: "Pictures Trash" }).getByRole("listitem");
    await expect(item.locator(`img[src="${url}?trash=1"]`)).toBeVisible();
    await item.getByRole("button", { name: "Put back" }).click();
    await expect(dm.getByText("Picture put back.")).toBeVisible();
    expect(await status(p1, url)).toBe(200);
  });

  test("a picture only used by a page in the Trash isn't 'unused'", async () => {
    await deletePage(dm, `${party}?page=partyloot`, "Loot");
    await go(dm, `${notes}/pictures`);
    await dm.getByRole("button", { name: "Delete all unused" }).click();
    await expect(dm.getByText(/moved to the Trash/).last()).toBeVisible();
    expect(sql(`SELECT count(*) FROM "NotebookImage" WHERE id = '${id}'`)).toBe("1");
  });
});

test("anything in the Trash over 30 days is deleted for good on its own", async () => {
  expect(inTrash("dmplot")).toBe("1");
  sql(`UPDATE "NotebookTrash" SET "deletedAt" = now() - interval '31 days' WHERE id = 'dmplot'`);
  sql(`UPDATE "NotebookTrash" SET "deletedAt" = now() - interval '29 days' WHERE id = 'p2own'`);
  await expect.poll(() => inTrash("dmplot"), { timeout: 15_000 }).toBe("0");
  expect(inTrash("p2own")).toBe("1");
});
