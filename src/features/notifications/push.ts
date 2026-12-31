import "server-only";
import webpush from "web-push";
import type { NotificationType } from "@prisma/client";

import { prisma } from "@/lib/prisma";

// Phone and browser notifications (Web Push). Each device that's switched
// them on has a PushSubscription; messages are encrypted to that device and
// handed to its browser's push service, signed with the app's own key pair
// (made on first use and kept in AppSettings, so there's nothing to set up).

export type PushPayload = { title: string; body?: string; url?: string; tag?: string };

/** Push services browsers use. The server only ever sends to these, so a
 * made-up "subscription" can't make it call other addresses (say, on the
 * home network). PUSH_ENDPOINT_ALLOW adds a host:port, for the tests. */
const PUSH_SERVICE_SUFFIXES = [
  "fcm.googleapis.com", // Chrome, Edge on Android, most Android browsers
  "push.services.mozilla.com", // Firefox
  "push.apple.com", // Safari, iPhone and iPad home-screen apps
  "notify.windows.com", // Edge on Windows
];

export function isAllowedEndpoint(endpoint: string) {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  const extra = process.env.PUSH_ENDPOINT_ALLOW;
  if (extra && url.host === extra) return true;
  if (url.protocol !== "https:" || url.port) return false;
  return PUSH_SERVICE_SUFFIXES.some((s) => url.hostname === s || url.hostname.endsWith(`.${s}`));
}

/** The app's push key pair, made the first time it's needed. */
export async function vapidKeys() {
  const settings = await prisma.appSettings.findUnique({ where: { id: "default" } });
  if (settings?.vapidPublicKey && settings.vapidPrivateKey) {
    return { publicKey: settings.vapidPublicKey, privateKey: settings.vapidPrivateKey };
  }
  const keys = webpush.generateVAPIDKeys();
  // Only fills them in if no one else just did, so every device uses the same pair.
  await prisma.appSettings.upsert({
    where: { id: "default" },
    create: { id: "default", vapidPublicKey: keys.publicKey, vapidPrivateKey: keys.privateKey },
    update: {},
  });
  await prisma.appSettings.updateMany({
    where: { id: "default", vapidPublicKey: null },
    data: { vapidPublicKey: keys.publicKey, vapidPrivateKey: keys.privateKey },
  });
  const saved = await prisma.appSettings.findUniqueOrThrow({ where: { id: "default" } });
  return { publicKey: saved.vapidPublicKey!, privateKey: saved.vapidPrivateKey! };
}

/** Who push services can contact about this app: its address if it's on
 * https, else a placeholder mailbox (they want one or the other). */
async function vapidSubject() {
  const settings = await prisma.appSettings.findUnique({ where: { id: "default" }, select: { publicUrl: true } });
  const origin = settings?.publicUrl || process.env.NEXTAUTH_URL || "";
  return origin.startsWith("https://") ? new URL(origin).origin : "mailto:dnd-planner@example.com";
}

/** Sends one message to every device these people have switched on. Devices
 * the push service says are gone are forgotten. Never throws. */
export async function sendPush(userIds: string[], payload: PushPayload) {
  if (userIds.length === 0) return;
  try {
    const subscriptions = await prisma.pushSubscription.findMany({ where: { userId: { in: userIds } } });
    if (subscriptions.length === 0) return;
    const { publicKey, privateKey } = await vapidKeys();
    const vapidDetails = { subject: await vapidSubject(), publicKey, privateKey };
    const body = JSON.stringify(payload);

    await Promise.all(
      subscriptions.map(async (sub) => {
        if (!isAllowedEndpoint(sub.endpoint)) return;
        // Built by web-push (signing and encryption), sent with fetch.
        const request = webpush.generateRequestDetails(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          body,
          { vapidDetails, TTL: 24 * 60 * 60, urgency: "normal" },
        );
        try {
          const res = await fetch(request.endpoint, {
            method: request.method,
            headers: request.headers as Record<string, string>,
            body: request.body ? new Uint8Array(request.body as Buffer) : undefined,
            signal: AbortSignal.timeout(10_000),
          });
          if (res.status === 404 || res.status === 410) {
            await prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
          } else if (!res.ok) {
            console.error(`Push to ${new URL(sub.endpoint).host} failed: ${res.status} ${await res.text().catch(() => "")}`);
          } else {
            await prisma.pushSubscription.update({ where: { id: sub.id }, data: { lastUsedAt: new Date() } });
          }
        } catch (e) {
          console.error(`Push to ${new URL(sub.endpoint).host} failed:`, e instanceof Error ? e.message : e);
        }
      }),
    );
  } catch (e) {
    console.error("Sending push notifications failed:", e);
  }
}

/** sendPush to whichever of these people haven't switched this type off. */
export async function pushToRecipients(userIds: string[], type: NotificationType, payload: PushPayload) {
  if (userIds.length === 0) return;
  try {
    const wanting = await prisma.user.findMany({
      where: { id: { in: userIds }, NOT: { mutedPushTypes: { has: type } }, pushSubscriptions: { some: {} } },
      select: { id: true },
    });
    await sendPush(wanting.map((u) => u.id), payload);
  } catch (e) {
    console.error("Sending push notifications failed:", e);
  }
}
