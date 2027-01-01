import { expect, test, type Browser, type Page } from "@playwright/test";

import {
  BASE_URL,
  DM,
  PLAYER1,
  PLAYER2,
  go,
  login,
  resetDatabase,
  sql,
  tamper,
  userId,
  confirmDialog,
} from "./support";

/**
 * Passkeys: added in Account settings, then used to sign in with no
 * password. Chromium plays the part of the fingerprint reader: a virtual
 * authenticator that "verifies" the person every time.
 */
test.describe.configure({ mode: "serial" });

let percy: Page, rin: Page;
let percysReader: Reader;

/** A passkey as Chromium's test reader holds it, private key and all. */
type Credential = {
  credentialId: string;
  isResidentCredential: boolean;
  rpId?: string;
  privateKey: string;
  userHandle?: string;
  signCount: number;
};
type Reader = { credentials: () => Promise<Credential[]>; add: (credential: Credential) => Promise<unknown> };

/** Gives the page a fingerprint reader that always says yes. */
async function fingerprintReader(page: Page): Promise<Reader> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return {
    credentials: async () => (await cdp.send("WebAuthn.getCredentials", { authenticatorId })).credentials,
    /** Puts a copy of a passkey on this reader, as a password manager syncing it would. */
    add: (credential: Credential) => cdp.send("WebAuthn.addCredential", { authenticatorId, credential }),
  };
}

/**
 * Chromium's test reader answers the email field's passkey suggestions at
 * once, as if the person picked one. To test the button, the page says it
 * can't suggest them.
 */
const noSuggestions = (page: Page) =>
  page.context().addInitScript(() => {
    PublicKeyCredential.isConditionalMediationAvailable = async () => false;
  });

async function addPasskey(page: Page) {
  await go(page, "/account");
  await page.getByRole("button", { name: "Add a passkey" }).click();
  await expect(page.getByText("Passkey added.")).toBeVisible();
}

/** Signs out by dropping the session cookie, then signs in with the passkey button. */
async function signInWithPasskey(page: Page) {
  await page.context().clearCookies({ name: /session-token/ });
  await go(page, "/signin");
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
}

const passkeyCount = (email: string) => sql(`SELECT count(*) FROM "Passkey" WHERE "userId" = '${userId(email)}'`);

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  [percy, rin] = await Promise.all([PLAYER1, PLAYER2].map((e) => login(browser, e)));
  await Promise.all([percy, rin].map(noSuggestions));
});

test.afterAll(async () => {
  await Promise.all([percy, rin].map((p) => p?.context().close()));
});

test("a player adds a passkey in Account settings, and is told about it", async () => {
  const reader = await fingerprintReader(percy);
  await addPasskey(percy);

  const list = percy.getByRole("list", { name: "Your passkeys" });
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByRole("listitem")).toContainText(/^Chrome on /);
  await expect(list.getByRole("listitem")).toContainText("not used yet");
  expect(passkeyCount(PLAYER1)).toBe("1");
  // The device keeps the private key; the planner only the public one.
  expect(await reader.credentials()).toHaveLength(1);
  percysReader = reader;
  expect(sql(`SELECT title FROM "Notification" WHERE type = 'PASSKEY_ADDED'`)).toBe("A passkey was added to your account");

  // Adding a second on the same device is refused by the device itself.
  await percy.getByRole("button", { name: "Add a passkey" }).click();
  await expect(percy.getByText("This device already has a passkey for your account.")).toBeVisible();
  expect(passkeyCount(PLAYER1)).toBe("1");
});

test("signing in with the passkey: no email or password", async () => {
  await signInWithPasskey(percy);
  await percy.waitForURL("**/dashboard");
  await go(percy, "/account");
  await expect(percy.getByText(PLAYER1)).toBeVisible();
  await expect(percy.getByRole("list", { name: "Your passkeys" })).toContainText("last used");
});

test("or by picking it from the email field's suggestions", async ({ browser }) => {
  // Another device, with Percy's passkey synced to it as it is now. (An old
  // copy would be refused: its signature counter would have gone backwards,
  // the sign of a copied key.)
  const context = await browser.newContext({ baseURL: BASE_URL });
  const page = await context.newPage();
  await (await fingerprintReader(page)).add((await percysReader.credentials())[0]);
  await go(page, "/signin");
  await page.waitForURL("**/dashboard");
  await expect(page.getByRole("button", { name: "Account menu" })).toContainText("PP");
  await context.close();
});

test("it can be renamed, and only by its owner", async () => {
  await go(percy, "/account");
  const item = percy.getByRole("list", { name: "Your passkeys" }).getByRole("listitem");
  await item.getByRole("button", { name: "Rename" }).click();
  await item.getByRole("textbox", { name: "Passkey name" }).fill("Work laptop");
  await item.getByRole("button", { name: "Save" }).click();
  await expect(percy.getByText("Renamed.")).toBeVisible();
  await expect(item).toContainText("Work laptop");

  // Rin, with a passkey of their own, tries to rename and remove Percy's.
  await fingerprintReader(rin);
  await addPasskey(rin);
  const own = sql(`SELECT id FROM "Passkey" WHERE "userId" = '${userId(PLAYER2)}'`);
  const victim = sql(`SELECT id FROM "Passkey" WHERE "userId" = '${userId(PLAYER1)}'`);
  const rinItem = rin.getByRole("list", { name: "Your passkeys" }).getByRole("listitem");
  await rinItem.getByRole("button", { name: "Rename" }).click();
  await rinItem.getByRole("textbox", { name: "Passkey name" }).fill("Mine now");
  expect(await tamper(rin, own, victim, () => rinItem.getByRole("button", { name: "Save" }).click())).toBe(true);
  await expect(rin.getByText("That passkey isn't on your account.")).toBeVisible();
  await rinItem.getByRole("button", { name: "Cancel" }).click();
  expect(await tamper(rin, own, victim, async () => {
    await rinItem.getByRole("button", { name: "Remove" }).click();
    await confirmDialog(rin, "Remove");
  })).toBe(true);
  expect(sql(`SELECT name FROM "Passkey" WHERE id = '${victim}'`)).toBe("Work laptop");
});

test("a disabled account can't sign in with its passkey", async () => {
  sql(`UPDATE "User" SET disabled = true WHERE email = '${PLAYER1}'`);
  await signInWithPasskey(percy);
  await expect(percy.getByText("That passkey didn't work. Try again, or sign in another way.")).toBeVisible();
  expect(new URL(percy.url()).pathname).toBe("/signin");
  sql(`UPDATE "User" SET disabled = false WHERE email = '${PLAYER1}'`);
});

test("a removed passkey stops working", async ({ browser }) => {
  // Removing it in Account settings.
  const signedIn = await login(browser, PLAYER1);
  await go(signedIn, "/account");
  const item = signedIn.getByRole("list", { name: "Your passkeys" }).getByRole("listitem");
  await item.getByRole("button", { name: "Remove" }).click();
  await confirmDialog(signedIn, "Remove");
  await expect(signedIn.getByText("Passkey removed.")).toBeVisible();
  await expect(signedIn.getByRole("list", { name: "Your passkeys" })).toHaveCount(0);
  expect(passkeyCount(PLAYER1)).toBe("0");
  await signedIn.context().close();

  // The device still has it, but the planner doesn't know it any more.
  await signInWithPasskey(percy);
  await expect(percy.getByText("That passkey isn't on any account here any more.", { exact: false })).toBeVisible();
  expect(new URL(percy.url()).pathname).toBe("/signin");
});

test("a made-up passkey answer posted straight to Auth.js doesn't sign in", async ({ browser }) => {
  const credentialId = sql(`SELECT "credentialId" FROM "Passkey" WHERE "userId" = '${userId(PLAYER2)}'`);
  const fake = {
    id: credentialId,
    rawId: credentialId,
    type: "public-key",
    clientExtensionResults: {},
    response: { clientDataJSON: "e30", authenticatorData: "AAAA", signature: "AAAA", userHandle: "" },
  };
  expect(await directPasskeySignIn(browser, JSON.stringify(fake))).toBe(false);
  expect(await directPasskeySignIn(browser, "not json")).toBe(false);
});

test("after a lost phone, an admin removes someone's passkeys and signs them out", async ({ browser }) => {
  sql(`UPDATE "User" SET role = 'ADMIN' WHERE email = '${DM}'`);
  const admin = await login(browser, DM);
  await go(admin, "/admin/users");
  const row = admin.getByRole("listitem").filter({ hasText: "Rin Rogue" });
  await expect(row).toContainText("1 passkey");
  await admin.getByRole("button", { name: "Actions for Rin Rogue" }).click();
  await admin.getByRole("menuitem", { name: "Remove passkeys (1)" }).click();
  await confirmDialog(admin, "Remove passkeys");
  await expect(admin.getByText("Passkeys removed. Rin Rogue is signed out everywhere.")).toBeVisible();
  await expect(row).not.toContainText("passkey");
  expect(passkeyCount(PLAYER2)).toBe("0");
  expect(sql(`SELECT title FROM "Notification" WHERE type = 'PASSKEYS_REMOVED' AND "recipientId" = '${userId(PLAYER2)}'`)).toBe(
    "An admin removed your passkeys",
  );
  // The admin's own passkeys are managed in Account settings, not here.
  await admin.getByRole("button", { name: /^Actions for Dana/ }).click();
  await expect(admin.getByRole("menuitem", { name: /Remove passkeys/ })).toHaveCount(0);
  await admin.context().close();

  // Whoever has the phone is signed out, and its passkey no longer works.
  await go(rin, "/dashboard");
  expect(new URL(rin.url()).pathname).toBe("/signin");
  await rin.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(rin.getByText("That passkey isn't on any account here any more.", { exact: false })).toBeVisible();
});

async function directPasskeySignIn(browser: Browser, response: string) {
  const context = await browser.newContext({ baseURL: BASE_URL });
  const { csrfToken } = await (await context.request.get("/api/auth/csrf")).json();
  await context.request.post("/api/auth/callback/passkey", {
    form: { response, csrfToken, callbackUrl: `${BASE_URL}/dashboard` },
    maxRedirects: 0,
  });
  const signedIn = (await context.cookies()).some((c) => c.name.includes("session-token"));
  await context.close();
  return signedIn;
}
