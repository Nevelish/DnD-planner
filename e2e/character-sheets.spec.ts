import http from "node:http";
import { expect, test, type Page } from "@playwright/test";

import { PLAYER1, PLAYER2, campaignId, go, login, resetDatabase, sql } from "./support";

/** Linking a character to its sheet: D&D Beyond in D&D campaigns, Pathbuilder
 * in Pathfinder ones. Both are faked here (DNDBEYOND_API_URL and
 * PATHBUILDER_API_URL in playwright.config.ts). */
test.describe.configure({ mode: "serial" });

let cid: string, percy: Page, rin: Page;
let server: http.Server;
let ezrenLevel = 3;
/** Who asked the fake Pathbuilder for a build: the player's "browser" or the "server". */
let pathbuilderAsks: string[] = [];

/** What Pathbuilder's json.php answers, as Foundry's importer reads it. */
const ezren = () => ({
  success: true,
  build: {
    name: "Ezren",
    class: "Wizard",
    level: ezrenLevel,
    ancestry: "Human",
    heritage: "Versatile Human",
    background: "Scholar",
    keyability: "int",
    abilities: { str: 10, dex: 14, con: 12, int: 18, wis: 12, cha: 10 },
    feats: [["Reach Spell", null, "Class Feat", 1]],
  },
});

const card = (page: Page, player: string) => page.locator('[data-slot="card"]', { hasText: `played by ${player}` });
const field = (page: Page, site: string) => page.getByRole("textbox", { name: `${site} link` });
/** Pastes a link or ID and submits it, as Link (or Sync, once something's linked) does. */
const paste = async (page: Page, site: string, value: string) => {
  await field(page, site).fill(value);
  await field(page, site).press("Enter");
};

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://fake");
    res.setHeader("content-type", "application/json");
    if (url.pathname.startsWith("/dndbeyond/")) {
      const id = url.pathname.split("/").pop();
      if (id !== "42") return res.writeHead(403).end("{}");
      return res.end(
        JSON.stringify({
          data: { name: "Thistle Ironwood", race: { fullName: "Wood Elf" }, classes: [{ level: 5, definition: { name: "Ranger" } }] },
        }),
      );
    }
    if (url.pathname === "/pathbuilder/json.php") {
      const id = url.searchParams.get("id");
      pathbuilderAsks.push(req.headers.origin ? "browser" : "server");
      // Like the real one, behind Cloudflare: browsers (which send an Origin
      // on a cross-site fetch) get through, servers get the bot check.
      if (!req.headers.origin) {
        return res.writeHead(403, { "content-type": "text/html" }).end("<!DOCTYPE html><title>Just a moment...</title>");
      }
      res.setHeader("access-control-allow-origin", "*");
      // Real PHP endpoints can answer JSON as text/html, with a byte-order mark.
      if (id === "123456") return res.setHeader("content-type", "text/html").end("\uFEFF" + JSON.stringify(ezren()));
      if (id === "500") return res.writeHead(500).end("oops");
      return res.end(JSON.stringify({ success: false }));
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(4720, "127.0.0.1", resolve));
  [percy, rin] = await Promise.all([login(browser, PLAYER1), login(browser, PLAYER2)]);
});

test.afterAll(async () => {
  await Promise.all([percy, rin].map((p) => p?.context().close()));
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test("in a D&D campaign, a player links their character to D&D Beyond", async () => {
  await go(percy, `/campaigns/${cid}/roster`);
  const mine = card(percy, "Percy Player");
  await expect(mine.getByRole("button", { name: "Link", exact: true })).toBeVisible();
  await paste(percy, "D&D Beyond", "https://www.dndbeyond.com/characters/99");
  await expect(percy.getByText("That character sheet is private.", { exact: false })).toBeVisible();
  await expect(mine.getByText("Sheet is private")).toBeVisible();

  await paste(percy, "D&D Beyond", "https://www.dndbeyond.com/characters/42");
  await expect(percy.getByText("Character synced from D&D Beyond.")).toBeVisible();
  await expect(mine).toContainText("Level 5 Wood Elf Ranger");
  await expect(mine.getByRole("link", { name: "Open on D&D Beyond" })).toHaveAttribute(
    "href",
    "https://www.dndbeyond.com/characters/42",
  );
  expect(sql(`SELECT "sheetSource" || ' ' || "sheetId" || ' ' || "sheetSyncStatus" FROM "Character" WHERE name = 'Thistle Ironwood'`)).toBe(
    "DNDBEYOND 42 SUCCESS",
  );

  await go(rin, `/campaigns/${cid}/roster`);
  await expect(card(rin, "Percy Player").getByText("Synced from D&D Beyond")).toBeVisible();
});

test("in a Pathfinder campaign, it's Pathbuilder, with heritage and background", async () => {
  sql(`UPDATE "Campaign" SET "gameSystem" = 'PF2E' WHERE id = '${cid}'`);
  await go(percy, `/campaigns/${cid}/roster`);
  const mine = card(percy, "Percy Player");
  // The D&D Beyond link doesn't carry over.
  await expect(field(percy, "D&D Beyond")).toHaveCount(0);
  await expect(mine.getByRole("link", { name: "Open on D&D Beyond" })).toHaveCount(0);
  await expect(field(percy, "Pathbuilder")).toHaveValue("");
  await expect(mine.getByText("Not linked")).toBeVisible();

  // Something that isn't a build ID, one Pathbuilder doesn't know, and Pathbuilder being down.
  await paste(percy, "Pathbuilder", "my wizard");
  await expect(percy.getByText("That doesn't look like a Pathbuilder build ID.", { exact: false })).toBeVisible();
  await paste(percy, "Pathbuilder", "999999");
  await expect(percy.getByText("Pathbuilder doesn't have a build with that ID.", { exact: false })).toBeVisible();
  await expect(mine.getByText("Build not found")).toBeVisible();
  pathbuilderAsks = [];
  await paste(percy, "Pathbuilder", "500");
  await expect(percy.getByText("Couldn't reach Pathbuilder right now.", { exact: false })).toBeVisible();
  await expect(mine).toContainText("Thistle Ironwood"); // nothing was changed
  // The browser asked first; when that failed, the server tried and was turned away.
  expect(pathbuilderAsks).toEqual(["browser", "server"]);
  pathbuilderAsks = [];

  // The link from Pathbuilder's JSON export works, as does the bare ID.
  await paste(percy, "Pathbuilder", "https://pathbuilder2e.com/json.php?id=123456");
  await expect(percy.getByText("Character synced from Pathbuilder.")).toBeVisible();
  await expect(mine).toContainText("Ezren");
  await expect(mine).toContainText("Level 3 Versatile Human Wizard · played by Percy Player");
  await expect(mine).toContainText("Scholar background");
  expect(
    sql(`SELECT "sheetSource" || ' ' || "sheetId" || ' ' || race || ' ' || heritage || ' ' || background FROM "Character" WHERE name = 'Ezren'`),
  ).toBe("PATHBUILDER 123456 Human Versatile Human Scholar");
  // The player's browser fetched it: Pathbuilder's bot check turns servers away.
  expect(pathbuilderAsks).toEqual(["browser"]);
  // The whole build is kept, not just what the roster shows.
  expect(sql(`SELECT "sheetSnapshot"->>'keyability' FROM "Character" WHERE name = 'Ezren'`)).toBe("int");

  await go(rin, `/campaigns/${cid}/roster`);
  await expect(card(rin, "Percy Player").getByText("Synced from Pathbuilder")).toBeVisible();
  await expect(card(rin, "Percy Player")).toContainText("Scholar background");
});

test("after levelling up in Pathbuilder, Sync brings it in", async () => {
  ezrenLevel = 4;
  sql(`UPDATE "Character" SET xp = 1040 WHERE name = 'Ezren'`);
  await go(percy, `/campaigns/${cid}/roster`);
  const mine = card(percy, "Percy Player");
  await expect(mine).toContainText("Level 3");
  await expect(mine.getByText("Ready to level up")).toBeVisible();
  await expect(mine.getByText("Level up in Pathbuilder, then press Sync below", { exact: false })).toBeVisible();
  await mine.getByRole("button", { name: "Sync from Pathbuilder" }).click();
  await expect(percy.getByText("Character synced from Pathbuilder.")).toBeVisible();
  await expect(mine).toContainText("Level 4 Versatile Human Wizard");
  // The level-up spent 1000 XP.
  await expect(mine).toContainText("40 / 1000");
  expect(sql(`SELECT xp FROM "Character" WHERE name = 'Ezren'`)).toBe("40");
});

test("heritage and background can be edited by hand, and unlinking keeps everything", async () => {
  await go(percy, `/campaigns/${cid}/roster`);
  const mine = card(percy, "Percy Player");
  await mine.getByRole("button", { name: "Unlink" }).click();
  await expect(percy.getByText("Unlinked. Your character details stay as they are.")).toBeVisible();
  await expect(mine.getByText("Not linked")).toBeVisible();
  await expect(mine).toContainText("Level 4 Versatile Human Wizard");
  expect(sql(`SELECT coalesce("sheetSource"::text, 'none') || ' ' || "sheetSyncStatus" FROM "Character" WHERE name = 'Ezren'`)).toBe(
    "none NOT_LINKED",
  );

  await mine.getByRole("button", { name: "Edit" }).click();
  const dialog = percy.getByRole("dialog");
  await expect(dialog.getByLabel("Ancestry (optional)")).toHaveValue("Human");
  await expect(dialog.getByLabel("Heritage (optional)")).toHaveValue("Versatile Human");
  await dialog.getByLabel("Heritage (optional)").fill("Skilled Human");
  await dialog.getByLabel("Background (optional)").fill("");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(percy.getByText("Character saved.")).toBeVisible();
  await expect(mine).toContainText("Level 4 Skilled Human Wizard");
  await expect(mine).not.toContainText("background");
  expect(sql(`SELECT coalesce(background, 'cleared') FROM "Character" WHERE name = 'Ezren'`)).toBe("cleared");
});

test("a D&D campaign doesn't ask for heritage or background", async () => {
  sql(`UPDATE "Campaign" SET "gameSystem" = 'DND5E' WHERE id = '${cid}'`);
  await go(percy, `/campaigns/${cid}/roster`);
  const mine = card(percy, "Percy Player");
  await expect(mine).toContainText("Level 4 Human Wizard");
  await mine.getByRole("button", { name: "Edit" }).click();
  const dialog = percy.getByRole("dialog");
  await expect(dialog.getByLabel("Race (optional)")).toHaveValue("Human");
  await expect(dialog.getByLabel("Heritage (optional)")).toHaveCount(0);
  // Saving without those fields leaves them alone.
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(percy.getByText("Character saved.")).toBeVisible();
  expect(sql(`SELECT heritage FROM "Character" WHERE name = 'Ezren'`)).toBe("Skilled Human");
});
