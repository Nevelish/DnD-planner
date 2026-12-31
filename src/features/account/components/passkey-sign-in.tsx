"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { KeyRoundIcon } from "lucide-react";
import {
  WebAuthnAbortService,
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
  sendSignal,
  startAuthentication,
} from "@simplewebauthn/browser";

import { passkeySignInAction, passkeySignInOptions } from "@/features/account/actions/passkey";
import { passkeyErrorMessage } from "@/lib/passkeyErrors";
import { Button } from "@/components/ui/button";

const noSubscription = () => () => {};

/**
 * "Sign in with a passkey", and passkeys offered in the email field's
 * suggestions where the browser does that. No email needed: the device
 * offers whichever passkeys it has for the planner.
 */
export function PasskeySignIn({ callbackUrl = "/dashboard" }: { callbackUrl?: string }) {
  const router = useRouter();
  const supported = useSyncExternalStore(noSubscription, browserSupportsWebAuthn, () => false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signInWithPasskey(autofill: boolean) {
    let origin = window.location.origin;
    try {
      const { options, origin: expected } = await passkeySignInOptions();
      origin = expected;
      if (window.location.origin !== expected) {
        if (!autofill) setError(`Passkeys only work at ${expected}.`);
        return;
      }
      const response = await startAuthentication({ optionsJSON: options, useBrowserAutofill: autofill });
      setBusy(true);
      setError(null);
      const result = await passkeySignInAction(response);
      if (result.success) {
        router.push(callbackUrl);
        router.refresh();
        return;
      }
      setBusy(false);
      setError(result.error ?? "That passkey didn't work.");
      // Tells the password manager this passkey is gone, where supported.
      if (result.unknown) sendSignal({ signalName: "unknownCredential", ...result.unknown }).catch(() => {});
    } catch (e) {
      setBusy(false);
      const message = passkeyErrorMessage(e, origin);
      if (message && !autofill) setError(message);
    }
  }

  // Offer passkeys in the email field's suggestions, until the person picks
  // one or uses the button (which cancels this and asks directly).
  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    browserSupportsWebAuthnAutofill().then((ok) => {
      if (ok && !cancelled) void signInWithPasskey(true);
    });
    return () => {
      cancelled = true;
      WebAuthnAbortService.cancelCeremony();
    };
    // Once per page: callbackUrl doesn't change while it's open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported]);

  if (!supported) return null;
  return (
    <div className="flex flex-col gap-2">
      <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={() => void signInWithPasskey(false)}>
        <KeyRoundIcon /> {busy ? "Signing in…" : "Sign in with a passkey"}
      </Button>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
