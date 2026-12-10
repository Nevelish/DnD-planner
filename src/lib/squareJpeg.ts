/** Pictures are uploaded at most this big; the server shrinks them again. */
const UPLOAD_SIZE = 512;

/** How far the player can zoom into a picture when positioning it. */
export const MAX_ZOOM = 4;

/** A square part of a picture, in the picture's own pixels. */
export type Crop = { x: number; y: number; size: number };

/**
 * The square to keep at `zoom` (1 = the biggest square that fits), centred
 * on (cx, cy) as nearly as it can be while staying inside the picture.
 */
export function cropAt(width: number, height: number, zoom: number, cx: number, cy: number): Crop {
  const size = Math.min(width, height) / Math.min(Math.max(zoom, 1), MAX_ZOOM);
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
  return { x: clamp(cx - size / 2, width - size), y: clamp(cy - size / 2, height - size), size };
}

/** In the browser: cuts `crop` out of the picture and shrinks it, so a 6 MB
 * phone photo uploads as ~60 KB. The server re-encodes it again (squareWebp). */
export function cropToJpeg(bitmap: ImageBitmap, crop: Crop): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.max(1, Math.round(Math.min(UPLOAD_SIZE, crop.size)));
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("no canvas"));
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, crop.x, crop.y, crop.size, crop.size, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/jpeg", 0.9),
  );
}
