"use server";

import { revalidatePath } from "next/cache";
import { AuthError, CredentialsSignin } from "next-auth";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";

import { prisma } from "@/lib/prisma";
import { signIn } from "@/lib/auth";
import { requireUserId } from "@/lib/permissions";
import { UserError } from "@/lib/userError";
import { createNotification } from "@/features/notifications/notifications";
import { relyingParty, rememberChallenge, signInOptions, takeChallenge, userHandle } from "@/lib/passkeys";

const MAX_PASSKEYS = 20;

const cleanName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, 60);

/** Step one of adding a passkey: what the signed-in person's device should make. */
export async function passkeyRegistrationOptions() {
  const userId = await requireUserId();
  const [user, existing] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true } }),
    prisma.passkey.findMany({ where: { userId }, select: { credentialId: true, transports: true } }),
  ]);
  if (existing.length >= MAX_PASSKEYS) {
    throw new UserError(`You have ${MAX_PASSKEYS} passkeys already. Remove one first.`);
  }
  const { rpID, rpName, origin } = await relyingParty();
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userID: new TextEncoder().encode(userId),
    userName: user.email ?? user.name ?? "Adventurer",
    userDisplayName: user.name ?? user.email ?? "",
    attestationType: "none",
    // So this device doesn't make a second one for the same account.
    excludeCredentials: existing.map((p) => ({ id: p.credentialId, transports: p.transports })),
    // Kept on the device ("discoverable"), so signing in needs no email; and
    // always behind the person's fingerprint, face or PIN.
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  rememberChallenge(options.challenge, { purpose: "register", userId });
  return { options, origin };
}

/** Step two: checks what the device made, and keeps its public key. */
export async function addPasskey(response: RegistrationResponseJSON, name: string) {
  const userId = await requireUserId();
  const { rpID, origin } = await relyingParty();
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: (challenge) => takeChallenge(challenge, "register", userId),
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch {
    throw new UserError("That passkey couldn't be checked. Try adding it again.");
  }
  if (!verification.verified) throw new UserError("That passkey couldn't be checked. Try adding it again.");

  const { credential, credentialBackedUp } = verification.registrationInfo;
  if (await prisma.passkey.findUnique({ where: { credentialId: credential.id }, select: { id: true } })) {
    throw new UserError("That passkey is already on an account here.");
  }
  const label = cleanName(name) || "Passkey";
  await prisma.passkey.create({
    data: {
      userId,
      credentialId: credential.id,
      publicKey: credential.publicKey,
      counter: BigInt(credential.counter),
      transports: credential.transports ?? [],
      backedUp: credentialBackedUp,
      name: label,
    },
  });
  // So a passkey added by someone else (on a computer left signed in) stands out.
  await createNotification({
    recipientId: userId,
    type: "PASSKEY_ADDED",
    title: "A passkey was added to your account",
    body: `“${label}” can now sign in to your account. If that wasn't you, remove it in Account settings.`,
    link: "/account#passkeys",
  });
  revalidatePath("/account");
}

export async function renamePasskey(id: string, name: string) {
  const userId = await requireUserId();
  const label = cleanName(name);
  if (!label) throw new UserError("Give the passkey a name.");
  const { count } = await prisma.passkey.updateMany({ where: { id, userId }, data: { name: label } });
  if (!count) throw new UserError("That passkey isn't on your account.");
  revalidatePath("/account");
}

/**
 * Removes one of the signed-in person's passkeys: it can't sign in any more.
 * Returns what the browser needs to tell the person's password manager, so
 * it can drop the passkey from the device too.
 */
export async function removePasskey(id: string) {
  const userId = await requireUserId();
  const { count } = await prisma.passkey.deleteMany({ where: { id, userId } });
  if (!count) throw new UserError("That passkey isn't on your account.");
  revalidatePath("/account");
  const [{ rpID }, left] = await Promise.all([
    relyingParty(),
    prisma.passkey.findMany({ where: { userId }, select: { credentialId: true } }),
  ]);
  return { rpID, userID: userHandle(userId), allAcceptedCredentialIDs: left.map((p) => p.credentialId) };
}

/** Step one of signing in with a passkey. Anyone can ask: it's a challenge, nothing more. */
export async function passkeySignInOptions() {
  return signInOptions();
}

export type PasskeySignInState = {
  success?: boolean;
  error?: string;
  /** Set when the passkey isn't on any account here, so the browser can forget it. */
  unknown?: { rpID: string; credentialID: string };
};

/** Step two: signs in with the device's signed answer. */
export async function passkeySignInAction(response: AuthenticationResponseJSON): Promise<PasskeySignInState> {
  try {
    await signIn("passkey", { response: JSON.stringify(response), redirect: false });
  } catch (error) {
    if (error instanceof CredentialsSignin && error.code === "too_many_attempts") {
      return { error: "Too many failed sign-in attempts. Wait 15 minutes and try again." };
    }
    if (error instanceof CredentialsSignin && error.code === "unknown_passkey") {
      const { rpID } = await relyingParty();
      return {
        error: "That passkey isn't on any account here any more. Sign in another way, then add a new one.",
        unknown: { rpID, credentialID: response.id },
      };
    }
    if (error instanceof AuthError) return { error: "That passkey didn't work. Try again, or sign in another way." };
    throw error;
  }
  return { success: true };
}
