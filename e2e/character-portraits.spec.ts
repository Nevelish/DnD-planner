import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

import { BASE_URL, DM, PLAYER1, PLAYER2, campaignId, go, login, resetDatabase, sql, tamper } from "./support";

/** Character pictures players upload (Pathfinder's Pathbuilder has none to
 * sync): shrunk and cleaned on the server, shown on the roster, and only to
 * people in the campaign. */
test.describe.configure({ mode: "serial" });

let cid: string, gm: Page, percy: Page, rin: Page;
let thistle: string, rinsCharacter: string;

const card = (page: Page, player: string) => page.locator('[data-slot="card"]', { hasText: `played by ${player}` });
const portraitOf = (page: Page, player: string) => card(page, player).locator("img").first();
const statusFor = async (page: Page, url: string) => (await page.context().request.get(url)).status();

/** A camera photo: big, not square, and with metadata that mustn't survive. */
const photo = () =>
  sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#46a" } })
    .jpeg()
    .withExif({ IFD0: { Copyright: "secret location 59.9N 10.7E" } })
    .toBuffer();

async function upload(page: Page, player: string) {
  await card(page, player)
    .getByLabel("Character picture file")
    .setInputFiles({ name: "portrait.jpg", mimeType: "image/jpeg", buffer: await photo() });
  await expect(page.getByText("Character picture updated.")).toBeVisible();
}

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  sql(`UPDATE "Campaign" SET "gameSystem" = 'PF2E' WHERE id = '${cid}'`);
  thistle = sql(`SELECT id FROM "Character" WHERE name = 'Thistle Ironwood'`);
  rinsCharacter = sql(`SELECT id FROM "Character" WHERE name = 'Rin Shadowstep'`);
  [gm, percy, rin] = await Promise.all([login(browser, DM), login(browser, PLAYER1), login(browser, PLAYER2)]);
});

test.afterAll(async () => {
  await Promise.all([gm, percy, rin].map((p) => p?.context().close()));
});

test("a player uploads a picture for their character, and the party sees it", async ({ browser }) => {
  await go(percy, `/campaigns/${cid}/roster`);
  await expect(card(percy, "Percy Player").locator("img")).toHaveCount(0);
  // Only on your own character.
  await expect(card(percy, "Rin Rogue").getByRole("button", { name: "Upload picture" })).toHaveCount(0);

  await upload(percy, "Percy Player");
  await expect(card(percy, "Percy Player").getByRole("button", { name: "Change picture" })).toBeVisible();
  const src = await portraitOf(percy, "Percy Player").getAttribute("src");
  expect(src).toMatch(new RegExp(`^/api/character-portraits/${thistle}\\?v=\\d+$`));
  await expect.poll(() => portraitOf(percy, "Percy Player").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(256);

  // Stored as a small square WebP, without the photo's metadata.
  const stored = sql(`SELECT encode(data, 'escape') FROM "CharacterPortrait" WHERE "characterId" = '${thistle}'`);
  expect(stored.slice(0, 4)).toBe("RIFF");
  expect(stored).not.toContain("secret location");
  const response = await percy.context().request.get(src!);
  expect(response.headers()["content-type"]).toBe("image/webp");
  const { width, height } = await sharp(await response.body()).metadata();
  expect([width, height]).toEqual([256, 256]);

  // The GM and the rest of the party see it on the roster.
  for (const page of [gm, rin]) {
    await go(page, `/campaigns/${cid}/roster`);
    await expect(portraitOf(page, "Percy Player")).toHaveAttribute("src", src!);
    expect(await statusFor(page, src!)).toBe(200);
  }

  // Nobody outside the campaign does.
  sql(`INSERT INTO "User" (id, email, name, "passwordHash", "createdAt", "updatedAt")
       SELECT 'outsider', 'outsider@example.com', 'Olga Outsider', "passwordHash", now(), now() FROM "User" WHERE email = '${DM}'`);
  const outsider = await login(browser, "outsider@example.com");
  expect(await statusFor(outsider, src!)).toBe(404);
  await outsider.context().close();
  const anonymous = await browser.newContext({ baseURL: BASE_URL });
  expect((await anonymous.request.get(src!)).status()).toBe(401);
  await anonymous.close();
});

test("you can't remove someone else's picture", async () => {
  await go(rin, `/campaigns/${cid}/roster`);
  await upload(rin, "Rin Rogue");
  await expect(card(rin, "Rin Rogue").getByRole("button", { name: "Remove picture" })).toBeVisible();

  const swapped = await tamper(rin, rinsCharacter, thistle, () =>
    card(rin, "Rin Rogue").getByRole("button", { name: "Remove picture" }).click(),
  );
  expect(swapped).toBe(true);
  await expect(rin.getByText("You can only change your own character's picture.")).toBeVisible();
  expect(sql(`SELECT count(*) FROM "CharacterPortrait" WHERE "characterId" = '${thistle}'`)).toBe("1");
});

test("an uploaded picture wins over one synced from D&D Beyond, which comes back on Remove", async () => {
  const synced = "https://www.dndbeyond.com/avatars/1/2/rin.png";
  sql(`UPDATE "Campaign" SET "gameSystem" = 'DND5E' WHERE id = '${cid}'`);
  sql(`UPDATE "Character" SET "portraitUrl" = '${synced}' WHERE id = '${rinsCharacter}'`);
  await go(rin, `/campaigns/${cid}/roster`);
  await expect(portraitOf(rin, "Rin Rogue")).toHaveAttribute("src", /^\/api\/character-portraits\//);

  await card(rin, "Rin Rogue").getByRole("button", { name: "Remove picture" }).click();
  await expect(rin.getByText("Character picture removed.")).toBeVisible();
  await expect(portraitOf(rin, "Rin Rogue")).toHaveAttribute("src", synced);
  await expect(card(rin, "Rin Rogue").getByText("Using the picture from D&D Beyond.")).toBeVisible();
  expect(sql(`SELECT count(*) FROM "CharacterPortrait" WHERE "characterId" = '${rinsCharacter}'`)).toBe("0");
  expect(sql(`SELECT "portraitUpdatedAt" IS NULL FROM "Character" WHERE id = '${rinsCharacter}'`)).toBe("t");
});

test("anything that isn't a picture is refused", async () => {
  await go(percy, `/campaigns/${cid}/roster`);
  await card(percy, "Percy Player")
    .getByLabel("Character picture file")
    .setInputFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)>") });
  await expect(percy.getByText("Your browser couldn't open that picture. Try a JPEG or PNG.")).toBeVisible();
});
