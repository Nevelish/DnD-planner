"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";

import { prisma, prismaIncludingDeleted } from "@/lib/prisma";
import { requireAdmin } from "@/lib/permissions";
import {
  adminSetPasswordSchema,
  createUserSchema,
  publicUrlSchema,
} from "@/features/admin/validations/admin";
import { UserError } from "@/lib/userError";
import { linkedDiscordIdOf } from "@/features/discord/roles";
import { formatBytes, runBackup } from "@/features/admin/backups";
import { createNotification } from "@/features/notifications/notifications";
import { enqueue } from "@/lib/jobs/queue";

export type ActionResult = { error?: string; success?: boolean };

export async function createUser(input: {
  name: string;
  email: string;
  password: string;
  isAdmin: boolean;
}) {
  await requireAdmin();

  const parsed = createUserSchema.safeParse(input);
  if (!parsed.success) {
    throw new UserError(parsed.error.issues[0]?.message ?? "Invalid input.");
  }

  const existing = await prisma.user.findUnique({
    where: { email: parsed.data.email },
  });
  if (existing) {
    throw new UserError("An account with that email already exists.");
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  await prisma.user.create({
    data: {
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
      role: input.isAdmin ? "ADMIN" : "USER",
    },
  });

  revalidatePath("/admin/users");
}

export async function setUserRole(userId: string, role: "ADMIN" | "USER") {
  await requireAdmin();

  if (role === "USER") {
    const otherAdmins = await prisma.user.count({
      where: { role: "ADMIN", NOT: { id: userId } },
    });
    if (otherAdmins === 0) {
      throw new UserError("At least one admin must remain.");
    }
  }

  await prisma.user.update({ where: { id: userId }, data: { role } });
  revalidatePath("/admin/users");
}

export async function setUserDisabled(userId: string, disabled: boolean) {
  const adminId = await requireAdmin();

  if (disabled && userId === adminId) {
    throw new UserError("You can't disable your own account.");
  }

  await prisma.user.update({ where: { id: userId }, data: { disabled } });
  revalidatePath("/admin/users");
}

export async function deleteUser(userId: string) {
  const adminId = await requireAdmin();

  if (userId === adminId) {
    throw new UserError("You can't delete your own account.");
  }

  // Their Discord roles from campaigns go too; looked up before the account is.
  const [memberships, discordId] = await Promise.all([
    prisma.campaignMember.findMany({ where: { userId }, select: { campaignId: true } }),
    linkedDiscordIdOf(userId),
  ]);
  try {
    // Campaigns they deleted, still in their Trash, go with the account
    // (and stay, if the account can't be deleted).
    await prismaIncludingDeleted.$transaction([
      prismaIncludingDeleted.campaign.deleteMany({ where: { ownerId: userId, deletedAt: { not: null } } }),
      prismaIncludingDeleted.user.delete({ where: { id: userId } }),
    ]);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003") {
      throw new UserError(
        "This account still owns a campaign, proposed a session, or authored a note — delete or reassign those first.",
      );
    }
    throw e;
  }
  await enqueue("discord.take-roles", { userId, campaignIds: memberships.map((m) => m.campaignId), discordId });

  revalidatePath("/admin/users");
}

export async function adminResetPassword(userId: string, newPassword: string) {
  await requireAdmin();

  const parsed = adminSetPasswordSchema.safeParse({ newPassword });
  if (!parsed.success) {
    throw new UserError(parsed.error.issues[0]?.message ?? "Invalid input.");
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.passwordHash) {
    throw new UserError(
      "This account signs in with Discord and has no password to reset.",
    );
  }

  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
  // Also signs the account out everywhere: whoever was using the old
  // password shouldn't stay signed in.
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash, sessionVersion: { increment: 1 } },
  });
}

/**
 * For a lost or stolen phone: removes all of someone's passkeys, so none of
 * them can sign in, and signs them out everywhere (a password reset alone
 * wouldn't stop a passkey). They sign in again with their password or
 * Discord and add new ones.
 */
export async function adminRemovePasskeys(userId: string) {
  const adminId = await requireAdmin();
  if (userId === adminId) {
    throw new UserError("Remove your own passkeys in Account settings.");
  }
  const [{ count }] = await prisma.$transaction([
    prisma.passkey.deleteMany({ where: { userId } }),
    prisma.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } }),
  ]);
  if (!count) throw new UserError("They have no passkeys.");
  await createNotification({
    recipientId: userId,
    type: "PASSKEYS_REMOVED",
    title: "An admin removed your passkeys",
    body: "They can't sign in to your account any more, and you were signed out everywhere. Add new ones in Account settings.",
    link: "/account#passkeys",
  });
  revalidatePath("/admin/users");
  return count;
}

export async function updatePublicUrlAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  await requireAdmin();

  const parsed = publicUrlSchema.safeParse({
    publicUrl: formData.get("publicUrl"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const publicUrl = parsed.data.publicUrl || null;

  await prisma.appSettings.upsert({
    where: { id: "default" },
    create: { id: "default", publicUrl },
    update: { publicUrl },
  });

  revalidatePath("/admin/settings");
  return { success: true };
}

/** When the nightly backup runs, and how many to keep (Admin -> Backups). */
export async function saveBackupSettings(formData: FormData) {
  await requireAdmin();
  const time = String(formData.get("time") ?? "").trim();
  const keep = Number(formData.get("keep"));
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new UserError("Pick a time of day, like 04:00.");
  }
  if (!Number.isInteger(keep) || keep < 1 || keep > 365) {
    throw new UserError("Keep between 1 and 365 backups.");
  }
  await prisma.appSettings.upsert({
    where: { id: "default" },
    create: { id: "default", backupTime: time, backupKeep: keep },
    update: { backupTime: time, backupKeep: keep },
  });
  revalidatePath("/admin/backups");
}

/** Makes a backup straight away, e.g. before an update. */
export async function backupNow() {
  await requireAdmin();
  const result = await runBackup();
  revalidatePath("/admin/backups");
  if (!result.ok) throw new UserError(`The backup failed: ${result.error}`);
  return { name: result.file.name, size: formatBytes(result.file.size) };
}
