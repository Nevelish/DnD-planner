"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/permissions";
import { UserError } from "@/lib/userError";
import { retryFailedJob } from "@/lib/jobs/status";

/** Admin → Jobs: try a job that gave up again, now. */
export async function retryJob(name: string, id: string) {
  await requireAdmin();
  if (typeof name !== "string" || typeof id !== "string" || !(await retryFailedJob(name, id))) {
    throw new UserError("That job isn't there any more.");
  }
  revalidatePath("/admin/jobs");
}
