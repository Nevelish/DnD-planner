"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CloudIcon, KeyRoundIcon } from "lucide-react";
import { browserSupportsWebAuthn, sendSignal, startRegistration } from "@simplewebauthn/browser";

import { addPasskey, passkeyRegistrationOptions, removePasskey, renamePasskey } from "@/features/account/actions/passkey";
import { errorMessage } from "@/lib/userError";
import { deviceLabel } from "@/features/account/deviceLabel";
import { passkeyErrorMessage } from "@/lib/passkeyErrors";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/confirm";

export type PasskeyView = {
  id: string;
  name: string;
  addedOn: string;
  lastUsedOn: string | null;
  backedUp: boolean;
};

const noSubscription = () => () => {};

/**
 * Account settings → Passkeys: add one on this device, and see, rename or
 * remove the ones on the account.
 */
export function PasskeysCard({ passkeys }: { passkeys: PasskeyView[] }) {
  const router = useRouter();
  const supported = useSyncExternalStore(noSubscription, browserSupportsWebAuthn, () => true);
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState("");

  const run = (action: () => Promise<void>) =>
    startTransition(async () => {
      try {
        await action();
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });

  const add = () =>
    startTransition(async () => {
      let origin = window.location.origin;
      try {
        const { options, origin: expected } = await passkeyRegistrationOptions();
        origin = expected;
        if (window.location.origin !== expected) {
          toast.error(`Passkeys only work at ${expected}. Open the planner there and try again.`);
          return;
        }
        const response = await startRegistration({ optionsJSON: options });
        await addPasskey(response, deviceLabel());
        toast.success("Passkey added. Next time, choose “Sign in with a passkey”.");
        router.refresh();
      } catch (e) {
        const message = passkeyErrorMessage(e, origin);
        if (message) toast.error(message);
      }
    });

  const remove = async (p: PasskeyView) => {
    const yes = await confirm({
      title: `Remove “${p.name}”?`,
      description: "It won't be able to sign in to your account any more.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!yes) return;
    run(async () => {
      const signal = await removePasskey(p.id);
      // Lets the password manager drop it from the device too, where the
      // browser supports that. Nothing to do if it doesn't.
      sendSignal({ signalName: "allAcceptedCredentials", ...signal }).catch(() => {});
      toast.success("Passkey removed.");
      router.refresh();
    });
  };

  const saveName = (p: PasskeyView) =>
    run(async () => {
      await renamePasskey(p.id, name);
      setRenaming(null);
      toast.success("Renamed.");
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-4 text-sm">
      {supported ? (
        <Button type="button" className="self-start" disabled={pending} onClick={add}>
          <KeyRoundIcon /> Add a passkey
        </Button>
      ) : (
        <p className="text-muted-foreground">This browser can&apos;t make passkeys. Try another browser or your phone.</p>
      )}

      {passkeys.length > 0 && (
        <ul className="flex flex-col divide-y rounded-lg border" aria-label="Your passkeys">
          {passkeys.map((p) => (
            <li key={p.id} aria-label={p.name} className="flex flex-col gap-2 px-3 py-2">
              {renaming === p.id ? (
                <form
                  className="flex flex-wrap items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveName(p);
                  }}
                >
                  <Input
                    aria-label="Passkey name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={60}
                    className="h-8 min-w-0 flex-1"
                    autoFocus
                  />
                  <Button type="submit" size="sm" disabled={pending || !name.trim()}>
                    Save
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setRenaming(null)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <KeyRoundIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="truncate font-medium">{p.name}</span>
                    {p.backedUp && (
                      <Badge variant="secondary" title="Saved in a password manager, so it's on your other devices too">
                        <CloudIcon aria-hidden /> Synced
                      </Badge>
                    )}
                  </span>
                  <span className="flex gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setName(p.name);
                        setRenaming(p.id);
                      }}
                    >
                      Rename
                    </Button>
                    <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => remove(p)}>
                      Remove
                    </Button>
                  </span>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Added {p.addedOn} · {p.lastUsedOn ? `last used ${p.lastUsedOn}` : "not used yet"}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
