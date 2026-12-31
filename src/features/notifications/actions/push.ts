"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/permissions";
import { UserError } from "@/lib/userError";
import { isAllowedEndpoint, sendPush } from "@/features/notifications/push";

const BASE64URL = /^[A-Za-z0-9_-]+=*$/;

/** Remembers this device, so the signed-in person's notifications are also
 * sent to it. A device that was someone else's (a shared computer) moves to
 * whoever is signed in now. */
export async function savePushSubscription(
  subscription: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } },
  label: string,
) {
  const userId = await requireUserId();
  const endpoint = String(subscription?.endpoint ?? "");
  const p256dh = String(subscription?.keys?.p256dh ?? "");
  const auth = String(subscription?.keys?.auth ?? "");
  if (!isAllowedEndpoint(endpoint) || endpoint.length > 1000) {
    throw new UserError("This browser's notification service isn't supported.");
  }
  if (!BASE64URL.test(p256dh) || p256dh.length < 80 || p256dh.length > 100 || !BASE64URL.test(auth) || auth.length < 16 || auth.length > 32) {
    throw new UserError("The browser sent an unexpected subscription. Try turning notifications on again.");
  }
  const data = { userId, p256dh, auth, label: label.slice(0, 80) || null };
  await prisma.pushSubscription.upsert({ where: { endpoint }, create: { endpoint, ...data }, update: data });
  revalidatePath("/account");
}

/** Forgets one of the signed-in person's devices: by its endpoint (from that
 * device, when it's switched off there) or its id (from the list). */
export async function removePushSubscription(which: { endpoint?: string; id?: string }) {
  const userId = await requireUserId();
  if (!which.endpoint && !which.id) return;
  await prisma.pushSubscription.deleteMany({
    where: { userId, ...(which.endpoint ? { endpoint: which.endpoint } : { id: which.id }) },
  });
  revalidatePath("/account");
}

/** "Send a test notification", to all of the signed-in person's devices. */
export async function sendTestPush() {
  const userId = await requireUserId();
  if ((await prisma.pushSubscription.count({ where: { userId } })) === 0) {
    throw new UserError("Turn notifications on on a device first.");
  }
  await sendPush([userId], {
    title: "Notifications are working",
    body: "This is how DnD Planner will let you know about sessions, polls and more.",
    url: "/account",
    tag: "test",
  });
}
