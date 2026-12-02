import { expect, test, type Page } from "@playwright/test";

import { DM, PLAYER1, PLAYER2, campaignId, fetchHtml, go, login, resetDatabase, sql, userId } from "./support";

/** Campaign-wide search: everything someone can already see, and nothing
 * else. Every text below mentions "lich", so only who can see what decides
 * the results. */
test.describe.configure({ mode: "serial" });

let cid: string, s1: string;
let dm: Page, percy: Page;

const page = (id: string, kind: string, ownerId: string | null, title: string, content: string, extra = "NULL") =>
  `('${id}', '${cid}', '${kind}', ${ownerId ? `'${ownerId}'` : "NULL"}, '${title}', '${content}', ${extra}, now())`;
const group = (p: Page, name: string) => p.getByRole("region", { name });
const titles = async (p: Page, name: string) =>
  (await group(p, name).locator("li").allInnerTexts()).map((t) => t.split("\n")[0].trim());

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  s1 = sql(`SELECT id FROM "SessionProposal" LIMIT 1`);
  const dmId = userId(DM);
  sql(`INSERT INTO "DmPage" (id, "campaignId", kind, "ownerId", title, content, "sessionProposalId", "updatedAt") VALUES
       ${page("dm_baron", "DM", null, "Baron Vex", "The baron secretly serves the Lich of Emberfall.")},
       ${page("dm_prep", "DM", null, "Session prep", "Prep: a lich ambush at the gate.", `'${s1}'`)},
       ${page("percy_theory", "PERSONAL", userId(PLAYER1), "My theory", "I think the lich is the innkeeper.")},
       ${page("rin_diary", "PERSONAL", userId(PLAYER2), "Diary", "The lich stole my dagger.")},
       ${page("party_town", "PARTY", null, "Emberfall", "The party heard rumours of a lich in Emberfall.")},
       ${page("party_elf", "PARTY", null, "Ærendil", "The elf Ærendil runs the Mötley Tavern by the docks.")}`);
  sql(`INSERT INTO "SessionProposal" (id, "campaignId", "proposedById", title, "startsAt", status, recap, description, "updatedAt") VALUES
       ('played', '${cid}', '${dmId}', 'Session 0: The Docks', now() - interval '10 days', 'COMPLETED', '## At the docks\n\nWe fought the **lich''s** servants.', NULL, now()),
       ('draft', '${cid}', '${dmId}', 'Lich hunt', now() + interval '30 days', 'DRAFT', NULL, NULL, now())`);
  sql(`UPDATE "SessionProposal" SET description = 'Bring dice: it is lich night.' WHERE id = '${s1}'`);
  sql(`UPDATE "Character" SET notes = 'Sworn enemy of the lich.' WHERE name = 'Thistle Ironwood'`);
  [dm, percy] = await Promise.all([login(browser, DM), login(browser, PLAYER1)]);
});

test.afterAll(async () => {
  await Promise.all([dm, percy].map((p) => p?.context().close()));
});

test("a player finds their own notebook, the party's, recaps, sessions and characters", async () => {
  await go(percy, `/campaigns/${cid}/search?q=lich`);
  expect(await titles(percy, "Notebook pages")).toEqual(expect.arrayContaining(["My theory", "Emberfall"]));
  expect(await titles(percy, "Notebook pages")).toHaveLength(2);
  expect(await titles(percy, "Recaps")).toEqual(["Session 0: The Docks"]);
  expect(await titles(percy, "Sessions")).toEqual(["Session 1: Into the Dungeon"]);
  expect(await titles(percy, "Characters")).toEqual(["Thistle Ironwood"]);

  // The recap's snippet is plain text, with the word highlighted.
  await expect(group(percy, "Recaps").locator("mark")).toHaveText("lich");
  await expect(group(percy, "Recaps")).toContainText("At the docks We fought the lich's servants.");
});

test("a player never sees the DM's notebook, prep, drafts or another player's notebook", async () => {
  const html = await fetchHtml(percy, `/campaigns/${cid}/search?q=lich`);
  for (const secret of ["secretly serves", "Baron Vex", "lich ambush", "Lich hunt", "stole my dagger"]) {
    expect(html, secret).not.toContain(secret);
  }
});

test("the DM finds their notebook and prep, but not players' private notebooks", async () => {
  await go(dm, `/campaigns/${cid}/search?q=lich`);
  const pages = await titles(dm, "Notebook pages");
  expect(pages).toEqual(expect.arrayContaining(["Baron Vex", "Session 1: Into the Dungeon", "Emberfall"]));
  expect(pages).toHaveLength(3);
  await expect(group(dm, "Notebook pages")).toContainText("Session prep ·");
  expect(await titles(dm, "Sessions")).toEqual(expect.arrayContaining(["Lich hunt", "Session 1: Into the Dungeon"]));
  await expect(group(dm, "Sessions")).toContainText("Draft ·");

  const html = await fetchHtml(dm, `/campaigns/${cid}/search?q=lich`);
  expect(html).not.toContain("innkeeper");
  expect(html).not.toContain("stole my dagger");
});

test("every word has to match", async () => {
  await go(percy, `/campaigns/${cid}/search?q=${encodeURIComponent("LICH innkeeper")}`);
  expect(await titles(percy, "Notebook pages")).toEqual(["My theory"]);
  await expect(group(percy, "Recaps")).toHaveCount(0);

  await go(percy, `/campaigns/${cid}/search?q=dragon`);
  await expect(percy.getByText("Nothing matches “dragon”.")).toBeVisible();
});

test("the search box in the campaign header, and results that open the right page", async () => {
  await go(percy, `/campaigns/${cid}`);
  const box = percy.getByRole("searchbox", { name: "Search this campaign" });
  await box.fill("rumours");
  await box.press("Enter");
  await percy.waitForURL(/\/search\?q=rumours/);
  await expect(box).toHaveValue("rumours");

  await group(percy, "Notebook pages").getByRole("link", { name: /Emberfall/ }).click();
  await percy.waitForURL(new RegExp(`/notes/party\\?page=party_town`));
  await expect(percy.getByText("The party heard rumours of a lich in Emberfall.")).toBeVisible();
});

test.describe("forgiving search", () => {
  test("typos, other word forms and accents still find things", async () => {
    await go(percy, `/campaigns/${cid}/search?q=embrfall`); // a letter missing
    expect(await titles(percy, "Notebook pages")).toEqual(["Emberfall"]);
    await expect(group(percy, "Notebook pages").locator("mark")).toHaveText("Emberfall");

    await go(percy, `/campaigns/${cid}/search?q=rumor`); // US spelling of "rumours"
    expect(await titles(percy, "Notebook pages")).toEqual(["Emberfall"]);
    await expect(group(percy, "Notebook pages").locator("mark")).toHaveText("rumours");

    await go(percy, `/campaigns/${cid}/search?q=innkeepers`); // plural
    expect(await titles(percy, "Notebook pages")).toEqual(["My theory"]);

    await go(percy, `/campaigns/${cid}/search?q=${encodeURIComponent("aerendil motley")}`); // without accents
    expect(await titles(percy, "Notebook pages")).toEqual(["Ærendil"]);
    await expect(group(percy, "Notebook pages").locator("mark")).toHaveText("Ærendil");
  });

  test("but not words that only look a bit alike, and short words are matched as typed", async () => {
    await go(percy, `/campaigns/${cid}/search?q=cavern`); // the text says "Tavern"
    await expect(percy.getByText("Nothing matches “cavern”.")).toBeVisible();
    await go(percy, `/campaigns/${cid}/search?q=lch`);
    await expect(percy.getByText("Nothing matches “lch”.")).toBeVisible();
  });

  test("exact matches come before close ones", async () => {
    sql(`INSERT INTO "DmPage" (id, "campaignId", kind, "ownerId", title, content, "sessionProposalId", "updatedAt") VALUES
         ${page("party_gossip", "PARTY", null, "Gossip", "Old rumors about the king.")}`);
    // "rumours" is in Emberfall as typed; Gossip only has "rumors". Gossip was edited last.
    await go(percy, `/campaigns/${cid}/search?q=rumours`);
    expect(await titles(percy, "Notebook pages")).toEqual(["Emberfall", "Gossip"]);
  });

  test("a typo never reaches what a player can't see", async () => {
    const html = await fetchHtml(percy, `/campaigns/${cid}/search?q=${encodeURIComponent("secrtly serrves")}`);
    expect(html).not.toContain("secretly serves");
    expect(html).toContain("Nothing matches");
  });

  test("the notebook's own search is forgiving too", async () => {
    await go(percy, `/campaigns/${cid}/notes/party?q=embrfall`);
    await expect(percy.getByText("The party heard rumours of a lich in Emberfall.")).toBeVisible();
  });
});
