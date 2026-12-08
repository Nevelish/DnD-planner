import "server-only";

import {
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type AuthenticationResponseJSON,
} from "@simplewebauthn/server";

import { prisma } from "@/lib/prisma";
import { getRequestOrigin } from "@/lib/requestOrigin";
import { passkeyRetryAfterMs, recordPasskeyFailure } from "@/lib/loginRateLimit";

/**
 * Passkeys, with SimpleWebAuthn. A passkey belongs to one web address (the
 * "relying party"): the planner's public address, the same one invite links
 * use. Opened at any other address, the browser refuses to use them.
 */
export async function relyingParty() {
  const url = new URL(await getRequestOrigin());
  return { rpID: url.hostname, origin: url.origin, rpName: "D&D Planner" };
}

/** The account's id as the passkey's user handle, base64url (for the browser's signals). */
export const userHandle = (userId: string) => Buffer.from(userId).toString("base64url");

// ---------- One-time challenges ----------

// Each sign-in or new passkey signs a random challenge the server made. They
// last five minutes and work once. Kept in memory like the sign-in rate limit
// (one app container), on globalThis because Next bundles the server actions
// and /api/auth separately.
const CHALLENGE_MS = 5 * 60_000;
const MAX_CHALLENGES = 5_000;

type Pending = { purpose: "register" | "sign-in"; userId?: string; expiresAt: number };
const globalForPasskeys = globalThis as unknown as { passkeyChallenges?: Map<string, Pending> };
const challenges = (globalForPasskeys.passkeyChallenges ??= new Map<string, Pending>());

export function rememberChallenge(challenge: string, pending: Omit<Pending, "expiresAt">, now = Date.now()) {
  if (challenges.size >= MAX_CHALLENGES) {
    for (const [key, p] of challenges) if (p.expiresAt <= now) challenges.delete(key);
    // Still full (someone asking for thousands): the oldest go first.
    for (const key of challenges.keys()) {
      if (challenges.size < MAX_CHALLENGES) break;
      challenges.delete(key);
    }
  }
  challenges.set(challenge, { ...pending, expiresAt: now + CHALLENGE_MS });
}

/** Uses up a challenge: true only the first time, before it expires, for the same purpose and person. */
export function takeChallenge(challenge: string, purpose: Pending["purpose"], userId?: string, now = Date.now()) {
  const pending = challenges.get(challenge);
  challenges.delete(challenge);
  return !!pending && pending.expiresAt > now && pending.purpose === purpose && pending.userId === userId;
}

// ---------- Signing in ----------

/** What the browser needs to ask for any passkey this site has: no email needed. */
export async function signInOptions() {
  const { rpID, origin } = await relyingParty();
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
  rememberChallenge(options.challenge, { purpose: "sign-in" });
  return { options, origin };
}

export type PasskeySignInResult =
  | { ok: true; user: { id: string; name: string | null; email: string | null; image: string | null } }
  | { ok: false; reason: "too-many" | "unknown" | "failed" };

function parseResponse(raw: unknown): AuthenticationResponseJSON | null {
  if (typeof raw !== "string" || raw.length > 20_000) return null;
  try {
    const parsed = JSON.parse(raw) as AuthenticationResponseJSON;
    return typeof parsed?.id === "string" && typeof parsed.response === "object" && parsed.response ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Checks a signed sign-in challenge: a passkey on an account here, signed
 * by the person's device after their fingerprint, face or PIN, for this
 * site, for a challenge it hasn't used before. Disabled accounts are refused.
 */
export async function verifyPasskeySignIn(raw: unknown, ip: string): Promise<PasskeySignInResult> {
  if (passkeyRetryAfterMs(ip) > 0) return { ok: false, reason: "too-many" };
  const fail = (reason: "unknown" | "failed"): PasskeySignInResult => {
    recordPasskeyFailure(ip);
    return { ok: false, reason };
  };

  const response = parseResponse(raw);
  if (!response) return fail("failed");

  const passkey = await prisma.passkey.findUnique({
    where: { credentialId: response.id },
    include: { user: { select: { id: true, name: true, email: true, image: true, disabled: true } } },
  });
  if (!passkey) return fail("unknown");

  const { rpID, origin } = await relyingParty();
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: (challenge) => takeChallenge(challenge, "sign-in"),
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: passkey.credentialId,
        publicKey: new Uint8Array(passkey.publicKey),
        counter: Number(passkey.counter),
        transports: passkey.transports,
      },
    });
  } catch {
    // A bad signature, a used or expired challenge, the wrong site, or a
    // counter that went backwards (a copied key).
    return fail("failed");
  }
  if (!verification.verified || passkey.user.disabled) return fail("failed");

  await prisma.passkey.update({
    where: { id: passkey.id },
    data: {
      counter: BigInt(verification.authenticationInfo.newCounter),
      backedUp: verification.authenticationInfo.credentialBackedUp,
      lastUsedAt: new Date(),
    },
  });
  const { id, name, email, image } = passkey.user;
  return { ok: true, user: { id, name, email, image } };
}
