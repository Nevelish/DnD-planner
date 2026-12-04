import crypto from "node:crypto";
import http from "node:http";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
// @ts-expect-error http_ece (web-push's encryption library) has no types
import ece from "http_ece";

import { BASE_URL, DM, PLAYER1, PLAYER2, campaignId, futureDate, go, login, resetDatabase, sql, userId } from "./support";

/**
 * Phone and browser notifications (Web Push). The browser's subscription is
 * stubbed (headless Chromium can't reach a real push service), and a fake
 * push service stands in for Google's/Apple's: the test decrypts each
 * message with the device's key, as the phone would.
 */
test.describe.configure({ mode: "serial" });

const PUSH_PORT = 4700; // PUSH_ENDPOINT_ALLOW in playwright.config.ts
const PUSH = `http://127.0.0.1:${PUSH_PORT}`;

type Received = { path: string; headers: http.IncomingHttpHeaders; body: Buffer };
let received: Received[] = [];
let server: http.Server;
let cid: string, dm: Page, percy: Page;

/** A device: its key pair and the secret the push service never sees. */
function makeDevice(path: string) {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  return {
    endpoint: `${PUSH}${path}`,
    p256dh: ecdh.getPublicKey().toString("base64url"),
    auth: auth.toString("base64url"),
    /** What the device would show for a message sent to it. */
    open: (body: Buffer) => JSON.parse(ece.decrypt(body, { version: "aes128gcm", privateKey: ecdh, authSecret: auth }).toString()),
  };
}
const percyPhone = makeDevice("/push/percy");
const rinPhone = makeDevice("/push/rin-gone");
const to = (device: { endpoint: string }) => received.filter((r) => `${PUSH}${r.path}` === device.endpoint);

/** Makes the browser's PushManager hand out this device's subscription. */
async function stubPushManager(context: BrowserContext, device: { endpoint: string; p256dh: string; auth: string }) {
  await context.grantPermissions(["notifications"], { origin: BASE_URL });
  await context.addInitScript(({ endpoint, p256dh, auth }) => {
    const KEY = "fake-push-subscribed";
    const fake = {
      endpoint,
      expirationTime: null,
      options: {},
      getKey: () => null,
      toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh, auth } }),
      unsubscribe: async () => (localStorage.removeItem(KEY), true),
    };
    PushManager.prototype.subscribe = async () => (localStorage.setItem(KEY, "1"), fake as unknown as PushSubscription);
    PushManager.prototype.getSubscription = async () => (localStorage.getItem(KEY) ? (fake as unknown as PushSubscription) : null);
  }, device);
}

test.beforeAll(async ({ browser }) => {
  resetDatabase();
  cid = campaignId();
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      received.push({ path: req.url ?? "", headers: req.headers, body: Buffer.concat(chunks) });
      res.writeHead(req.url?.includes("gone") ? 410 : 201).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(PUSH_PORT, "127.0.0.1", resolve));
  dm = await login(browser, DM);
  percy = await login(browser, PLAYER1);
  await stubPushManager(percy.context(), percyPhone);
});

test.afterAll(async () => {
  await Promise.all([dm, percy].map((p) => p?.context().close()));
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test("the service worker is served to anyone", async ({ request }) => {
  const res = await request.get("/sw.js");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("javascript");
  expect(await res.text()).toContain("notificationclick");
});

test("a player turns notifications on for their device and gets a test", async () => {
  await go(percy, "/account");
  await percy.getByRole("button", { name: "Turn on for this device" }).click();
  await expect(percy.getByText("Notifications are on for this device.")).toBeVisible();
  expect(sql(`SELECT endpoint || ' ' || label FROM "PushSubscription"`)).toBe(`${percyPhone.endpoint} Chrome on Windows`);
  await expect(percy.getByRole("list", { name: "Devices that get notifications" })).toContainText("Chrome on Windows (this one)");

  await percy.getByRole("button", { name: "Send a test notification" }).click();
  await expect.poll(() => to(percyPhone).length).toBe(1);
  const [message] = to(percyPhone);
  expect(message.headers["content-encoding"]).toBe("aes128gcm");
  expect(message.headers.authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);
  expect(percyPhone.open(message.body)).toEqual({
    title: "Notifications are working",
    body: "This is how DnD Planner will let you know about sessions, polls and more.",
    url: "/account",
    tag: "test",
  });
});

test("news reaches players' devices; devices the push service says are gone are forgotten", async () => {
  sql(`INSERT INTO "PushSubscription" (id, "userId", endpoint, p256dh, auth, label)
       VALUES ('rin_phone', '${userId(PLAYER2)}', '${rinPhone.endpoint}', '${rinPhone.p256dh}', '${rinPhone.auth}', 'Safari on iPhone')`);
  received = [];

  await go(dm, `/campaigns/${cid}/sessions`);
  await dm.getByRole("button", { name: "Propose a session" }).click();
  await dm.fill("#startsAt", futureDate(3, "19:00"));
  await dm.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(dm.getByRole("dialog")).toHaveCount(0);

  await expect.poll(() => to(percyPhone).length).toBe(1);
  const pushed = percyPhone.open(to(percyPhone)[0].body);
  expect(pushed.title).toBe("New session proposed");
  expect(pushed.url).toMatch(new RegExp(`^/campaigns/${cid}/sessions/\\w+$`));
  // Rin's phone was sent it too, and is forgotten after the push service said it's gone.
  await expect.poll(() => to(rinPhone).length).toBe(1);
  await expect.poll(() => sql(`SELECT count(*) FROM "PushSubscription" WHERE id = 'rin_phone'`)).toBe("0");
  // The DM made it, so the DM isn't told.
  expect(received).toHaveLength(2);
});

test("each kind of news can be switched off for devices, and RSVP changes start off", async () => {
  expect(sql(`SELECT "mutedPushTypes" FROM "User" WHERE email = '${PLAYER1}'`)).toBe("{RSVP_CHANGED,MEMBER_JOINED,MEMBER_LEFT}");
  await go(percy, "/account");
  await percy.getByRole("checkbox", { name: "New session proposed: phone" }).uncheck();
  await percy.locator('[data-slot="card"]', { hasText: "What you want to hear about" }).getByRole("button", { name: "Save" }).click();
  await expect(percy.getByText("Notification settings saved.")).toBeVisible();
  expect(sql(`SELECT 'SESSION_PROPOSED' = ANY("mutedPushTypes") FROM "User" WHERE email = '${PLAYER1}'`)).toBe("t");
  // Still in the bell.
  expect(sql(`SELECT 'SESSION_PROPOSED' = ANY("mutedNotificationTypes") FROM "User" WHERE email = '${PLAYER1}'`)).toBe("f");

  received = [];
  await go(dm, `/campaigns/${cid}/sessions`);
  await dm.getByRole("button", { name: "Propose a session" }).click();
  await dm.fill("#startsAt", futureDate(4, "19:00"));
  await dm.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(dm.getByRole("dialog")).toHaveCount(0);
  await percy.waitForTimeout(1500); // pushes go out in the background; give it time to (not) happen
  expect(to(percyPhone)).toHaveLength(0);
});

test("the server only sends to real push services", async ({ browser }) => {
  const rin = await login(browser, PLAYER2);
  await stubPushManager(rin.context(), { ...makeDevice("/x"), endpoint: "https://intranet.example.com/push" });
  await go(rin, "/account");
  await rin.getByRole("button", { name: "Turn on for this device" }).click();
  await expect(rin.getByText("This browser's notification service isn't supported.")).toBeVisible();
  expect(sql(`SELECT count(*) FROM "PushSubscription" WHERE "userId" = '${userId(PLAYER2)}'`)).toBe("0");
  await rin.context().close();
});

test("the service worker turns a push message into a notification", async () => {
  await go(percy, "/account");
  const context = percy.context();
  const cdp = await context.newCDPSession(percy);
  const registrations: { registrationId: string; scopeURL: string }[] = [];
  cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => registrations.push(...e.registrations));
  await cdp.send("ServiceWorker.enable");
  await percy.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => registrations.some((r) => r.scopeURL === `${BASE_URL}/`)).toBe(true);
  const { registrationId } = registrations.find((r) => r.scopeURL === `${BASE_URL}/`)!;

  // Whether the browser may then display it is the browser's business (and
  // Playwright's headless shell never may), so the test records what the
  // worker asks it to show.
  const worker =
    context.serviceWorkers().find((w) => w.url().endsWith("/sw.js")) ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate(() => {
    const sw = self as unknown as {
      shown: unknown[];
      registration: { showNotification: (title: string, options: NotificationOptions) => Promise<void> };
    };
    sw.shown = [];
    sw.registration.showNotification = async (title, options) => {
      sw.shown.push({ title, body: options.body, tag: options.tag, url: (options.data as { url?: string })?.url });
    };
  });

  await cdp.send("ServiceWorker.deliverPushMessage", {
    origin: BASE_URL,
    registrationId,
    data: JSON.stringify({ title: "Session confirmed", body: "Friday at 19:00", url: `/campaigns/${cid}`, tag: "t1" }),
  });
  const shown = () => worker.evaluate(() => (self as unknown as { shown: unknown[] }).shown);
  await expect.poll(shown).toEqual([{ title: "Session confirmed", body: "Friday at 19:00", tag: "t1", url: `/campaigns/${cid}` }]);
});

test("turning it off forgets the device", async () => {
  await go(percy, "/account");
  await percy.getByRole("button", { name: "Turn off here" }).click();
  await expect(percy.getByText("Notifications are off for this device.")).toBeVisible();
  expect(sql(`SELECT count(*) FROM "PushSubscription"`)).toBe("0");
  await expect(percy.getByRole("button", { name: "Turn on for this device" })).toBeVisible();
});
