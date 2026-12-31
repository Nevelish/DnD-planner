import fs from "node:fs";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { BACKUP_NAME, inBackupDir } from "@/features/admin/backups";

/** Downloads one backup file, for admins only. */
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const session = await auth();
  const { name } = await params;
  // Only names the app itself gives backups, so nothing else in (or outside)
  // the folder can be fetched. "Not found" either way.
  if (session?.user?.role !== "ADMIN" || !BACKUP_NAME.test(name)) {
    return new NextResponse("Not found", { status: 404 });
  }

  const file = inBackupDir(name);
  const stat = await fs.promises.stat(file).catch(() => null);
  if (!stat?.isFile()) return new NextResponse("Not found", { status: 404 });

  const body = Readable.toWeb(fs.createReadStream(file)) as ReadableStream<Uint8Array>;
  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(stat.size),
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
