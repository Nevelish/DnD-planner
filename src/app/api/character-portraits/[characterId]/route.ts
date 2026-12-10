import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/permissions";
import { SQUARE_PICTURE_HEADERS } from "@/lib/squarePicture";

/** A character's uploaded picture, for people in that character's campaign. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ characterId: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const { characterId } = await params;
  // Outsiders get the same answer as for a picture that doesn't exist.
  const portrait = await prisma.characterPortrait.findFirst({
    where: {
      characterId,
      character: { campaign: { members: { some: { userId } } } },
    },
    select: { data: true },
  });
  if (!portrait) {
    return new NextResponse("Not found", { status: 404 });
  }

  return new NextResponse(new Uint8Array(portrait.data), { headers: SQUARE_PICTURE_HEADERS });
}
