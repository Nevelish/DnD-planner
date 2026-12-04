"use client";

import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BellRingIcon, SmartphoneIcon, XIcon } from "lucide-react";

import { removePushSubscription, savePushSubscription, sendTestPush } from "@/lib/actions/push";
import { errorMessage } from "@/lib/userError";
import { Button } from "@/components/ui/button";

export type PushDevice = { id: string; endpoint: string; label: string | null; addedOn: string };

type Support = "checking" | "ready" | "install-first" | "unsupported";

/** The app's public key, as the bytes PushManager.subscribe wants. */
function keyBytes(base64url: string) {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

/** Whether this browser can get push notifications. Only known in the
 * browser, so the server renders "checking". */
function browserSupport(): Support {
  const capable = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (capable) return "ready";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const installed = window.matchMedia("(display-mode: standalone)").matches;
  return ios && !installed ? "install-first" : "unsupported";
}
const noSubscription = () => () => {};

/** "Chrome on Android", for the list of devices. */
function deviceLabel() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

/**
 * Phone and browser notifications: switch them on for this device, send a
 * test, and see (and remove) the devices that get them.
 */
export function PushNotificationsCard({ publicKey, devices }: { publicKey: string; devices: PushDevice[] }) {
  const router = useRouter();
  const support = useSyncExternalStore(noSubscription, browserSupport, (): Support => "checking");
  const [thisEndpoint, setThisEndpoint] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Whether this device is switched on already.
  useEffect(() => {
    if (support !== "ready") return;
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => setThisEndpoint(sub?.endpoint ?? null))
      .catch(() => {});
  }, [support]);

  const thisDeviceOn = !!thisEndpoint && devices.some((d) => d.endpoint === thisEndpoint);

  function run(action: () => Promise<void>) {
    startTransition(async () => {
      try {
        await action();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  const turnOn = () =>
    run(async () => {
      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      if ((await Notification.requestPermission()) !== "granted") {
        toast.error("Notifications are blocked for this site. Allow them in your browser's site settings, then try again.");
        return;
      }
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
      await savePushSubscription(subscription.toJSON(), deviceLabel());
      setThisEndpoint(subscription.endpoint);
      toast.success("Notifications are on for this device.");
      router.refresh();
    });

  const turnOff = () =>
    run(async () => {
      const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (subscription) {
        await removePushSubscription({ endpoint: subscription.endpoint });
        await subscription.unsubscribe();
      }
      setThisEndpoint(null);
      toast.success("Notifications are off for this device.");
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-4 text-sm">
      {support === "install-first" && (
        <p className="text-muted-foreground">
          On iPhone and iPad, add the planner to your Home Screen first: tap Share, then <strong>Add to Home Screen</strong>.
          Open it from there and come back to this page.
        </p>
      )}
      {support === "unsupported" && (
        <p className="text-muted-foreground">This browser can&apos;t show notifications from websites.</p>
      )}
      {support === "ready" && (
        <div className="flex flex-wrap items-center gap-2">
          {thisDeviceOn ? (
            <>
              <span className="mr-1 flex items-center gap-1.5 font-medium">
                <BellRingIcon className="size-4" aria-hidden /> On for this device
              </span>
              <Button type="button" variant="outline" size="sm" disabled={isPending} onClick={() => run(sendTestPush)}>
                Send a test notification
              </Button>
              <Button type="button" variant="ghost" size="sm" disabled={isPending} onClick={turnOff}>
                Turn off here
              </Button>
            </>
          ) : (
            <Button type="button" disabled={isPending} onClick={turnOn}>
              <BellRingIcon /> Turn on for this device
            </Button>
          )}
        </div>
      )}

      {devices.length > 0 && (
        <ul className="flex flex-col divide-y rounded-lg border" aria-label="Devices that get notifications">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="flex min-w-0 items-center gap-2">
                <SmartphoneIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate">
                  {d.label ?? "A device"}
                  {d.endpoint === thisEndpoint && <span className="text-muted-foreground"> (this one)</span>}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">since {d.addedOn}</span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Stop notifications on ${d.label ?? "this device"}`}
                disabled={isPending}
                onClick={() =>
                  run(async () => {
                    await removePushSubscription({ id: d.id });
                    router.refresh();
                  })
                }
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Which events you get on your devices is the <strong>Phone</strong> column below.
      </p>
    </div>
  );
}
