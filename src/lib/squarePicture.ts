import sharp from "sharp";

import { UserError } from "@/lib/userError";

// The browser already crops and shrinks the picture before sending it, so
// this stays well under Next's 1 MB server-action limit.
export const MAX_SQUARE_UPLOAD_BYTES = 900_000;
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp", "gif", "avif", "heif"]);

/**
 * Turns an uploaded file into a clean 256×256 WebP for a profile or
 * character picture. Decoding and re-encoding it here means only a real
 * picture is ever stored or served: no hidden metadata (EXIF, including phone
 * GPS location), and nothing that isn't really a picture (SVG, PDF and the
 * like are refused).
 */
export async function squareWebp(file: FormDataEntryValue | null): Promise<Uint8Array<ArrayBuffer>> {
  if (!(file instanceof File) || file.size === 0) {
    throw new UserError("Pick a picture to upload.");
  }
  if (file.size > MAX_SQUARE_UPLOAD_BYTES) {
    throw new UserError("That picture is too large.");
  }
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), {
      limitInputPixels: 40_000_000,
    });
    const { format } = await image.metadata();
    if (!format || !ALLOWED_FORMATS.has(format)) throw new UserError("unsupported");
    const encoded = await image
      .rotate() // apply the camera's orientation before the metadata is dropped
      .resize(256, 256, { fit: "cover" })
      .webp({ quality: 85 })
      .toBuffer();
    return new Uint8Array(encoded);
  } catch {
    throw new UserError("That file isn't a picture we can read. Try a JPEG or PNG.");
  }
}

/** Headers for serving one of those pictures. */
export const SQUARE_PICTURE_HEADERS = {
  "Content-Type": "image/webp",
  // URLs carry ?v=<upload time>, so a cached copy never goes stale.
  "Cache-Control": "private, max-age=31536000, immutable",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'",
};
