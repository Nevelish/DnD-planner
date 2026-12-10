const UPLOAD_SIZE = 512;

/** In the browser: crops the middle square out of the picked photo and
 * shrinks it, so a 6 MB phone photo uploads as ~60 KB. The server re-encodes
 * it again (squareWebp). */
export async function toSquareJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file); // honours EXIF rotation
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(UPLOAD_SIZE, side);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/jpeg", 0.9),
  );
}
