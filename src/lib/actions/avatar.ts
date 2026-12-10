"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/permissions";
import { squareWebp } from "@/lib/squarePicture";

/** Saves a new profile picture, re-encoded on the server (see squareWebp). */
export async function uploadAvatar(formData: FormData) {
  const userId = await requireUserId();
  const data = await squareWebp(formData.get("avatar"));

  const now = new Date();
  await prisma.$transaction([
    prisma.userAvatar.upsert({
      where: { userId },
      create: { userId, data },
      update: { data },
    }),
    prisma.user.update({ where: { id: userId }, data: { avatarUpdatedAt: now } }),
  ]);

  // The picture shows in the nav on every page.
  revalidatePath("/", "layout");
  return { avatarUpdatedAt: now.toISOString() };
}

export async function removeAvatar() {
  const userId = await requireUserId();
  await prisma.$transaction([
    prisma.userAvatar.deleteMany({ where: { userId } }),
    prisma.user.update({ where: { id: userId }, data: { avatarUpdatedAt: null } }),
  ]);
  revalidatePath("/", "layout");
}
