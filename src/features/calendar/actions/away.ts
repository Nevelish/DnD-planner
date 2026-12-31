"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUserId } from "@/lib/permissions";
import { createAwayPeriod, deleteAwayPeriods } from "@/features/calendar/awayPeriods";
import { UserError } from "@/lib/userError";

async function requireSignedIn() {
  const userId = await getCurrentUserId();
  if (!userId) throw new UserError("You must be signed in.");
  return userId;
}

/** Adds days the signed-in user can't play. They belong to the person, so
 * every campaign they're in sees them. */
export async function addAwayPeriod(formData: FormData) {
  const userId = await requireSignedIn();
  await createAwayPeriod(userId, {
    startsOn: formData.get("startsOn"),
    endsOn: formData.get("endsOn"),
    note: formData.get("note") ?? undefined,
  });
  revalidatePath("/", "layout");
}

/** Removes one of the signed-in user's own away periods. */
export async function removeAwayPeriod(periodId: string) {
  const userId = await requireSignedIn();
  if ((await deleteAwayPeriods(userId, [periodId])) === 0) {
    throw new UserError("Those away dates were already removed.");
  }
  revalidatePath("/", "layout");
}
