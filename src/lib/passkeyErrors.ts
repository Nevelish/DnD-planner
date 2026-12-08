import { errorMessage } from "@/lib/userError";

/** Why the browser said no, in words; null when the person just cancelled. */
export function passkeyErrorMessage(error: unknown, origin: string): string | null {
  const { name, code } = (error ?? {}) as { name?: string; code?: string };
  if (code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return "This device already has a passkey for your account.";
  if (code === "ERROR_INVALID_DOMAIN" || code === "ERROR_INVALID_RP_ID") {
    return `Passkeys only work at ${origin}. Open the planner there and try again.`;
  }
  if (name === "NotAllowedError" || name === "AbortError" || code === "ERROR_CEREMONY_ABORTED") return null;
  return errorMessage(error);
}
