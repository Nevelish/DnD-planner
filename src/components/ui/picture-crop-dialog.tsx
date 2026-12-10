"use client";

import { useEffect, useRef, useState } from "react";
import { ZoomInIcon, ZoomOutIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MAX_ZOOM, cropAt, cropToJpeg } from "@/lib/squareJpeg";

/** The preview's size on screen, in CSS pixels. */
const VIEW = 288;

/**
 * Lets the player position a picture before it's uploaded: drag it (or use
 * the arrow keys) to move it and the slider to zoom. What's inside the
 * circle is what gets uploaded, as a square JPEG for `onConfirm`.
 */
export function PictureCropDialog({
  file,
  title,
  busy,
  onCancel,
  onConfirm,
  onUnreadable,
}: {
  file: File;
  title: string;
  /** Saving: the buttons wait. */
  busy: boolean;
  onCancel: () => void;
  onConfirm: (blob: Blob) => void;
  /** The browser couldn't open the file as a picture. */
  onUnreadable: () => void;
}) {
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState({ cx: 0, cy: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastPointer = useRef<{ x: number; y: number } | null>(null);
  const unreadable = useRef(onUnreadable);
  useEffect(() => {
    unreadable.current = onUnreadable;
  });

  useEffect(() => {
    let cancelled = false;
    let opened: ImageBitmap | null = null;
    createImageBitmap(file).then( // honours EXIF rotation
      (b) => {
        if (cancelled) return b.close();
        opened = b;
        setCenter({ cx: b.width / 2, cy: b.height / 2 });
        setBitmap(b);
      },
      () => !cancelled && unreadable.current(),
    );
    return () => {
      cancelled = true;
      opened?.close();
    };
  }, [file]);

  const crop = bitmap ? cropAt(bitmap.width, bitmap.height, zoom, center.cx, center.cy) : null;

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || !bitmap || !crop) return;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.drawImage(bitmap, crop.x, crop.y, crop.size, crop.size, 0, 0, ctx.canvas.width, ctx.canvas.height);
  });

  /** Moves the picture by (dx, dy) screen pixels. */
  function move(dx: number, dy: number) {
    if (!crop) return;
    const scale = crop.size / (canvasRef.current?.clientWidth || VIEW);
    // From where the square really is, so dragging back from an edge
    // responds straight away.
    setCenter({ cx: crop.x + crop.size / 2 - dx * scale, cy: crop.y + crop.size / 2 - dy * scale });
  }

  function changeZoom(next: number) {
    if (crop) setCenter({ cx: crop.x + crop.size / 2, cy: crop.y + crop.size / 2 });
    setZoom(Math.min(Math.max(next, 1), MAX_ZOOM));
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const step = VIEW / 20;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    if (moves[e.key]) move(...moves[e.key]);
    else if (e.key === "+" || e.key === "=") changeZoom(zoom + 0.25);
    else if (e.key === "-") changeZoom(zoom - 0.25);
    else return;
    e.preventDefault();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onCancel()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Drag the picture to move it and zoom with the slider. What&apos;s inside the circle
            is what everyone sees.
          </DialogDescription>
        </DialogHeader>
        <div
          className="relative mx-auto touch-none overflow-hidden rounded-md bg-muted select-none"
          style={{ width: VIEW, height: VIEW }}
        >
          <canvas
            ref={canvasRef}
            width={VIEW * 2}
            height={VIEW * 2}
            tabIndex={0}
            role="img"
            aria-label="Picture position. Drag it, or use the arrow keys to move it and + or - to zoom."
            className="absolute inset-0 size-full cursor-grab outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              lastPointer.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerMove={(e) => {
              const last = lastPointer.current;
              if (!last) return;
              move(e.clientX - last.x, e.clientY - last.y);
              lastPointer.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerUp={() => (lastPointer.current = null)}
            onPointerCancel={() => (lastPointer.current = null)}
            onKeyDown={onKeyDown}
          />
          {/* Darkens what's outside the circle. */}
          <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgba(0,0,0,0.5)] ring-2 ring-white/80" />
          {!bitmap && (
            <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
              Opening…
            </p>
          )}
        </div>
        <label className="flex items-center gap-2">
          <ZoomOutIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            disabled={!bitmap}
            aria-label="Zoom"
            className="w-full accent-primary"
            onChange={(e) => changeZoom(Number(e.target.value))}
          />
          <ZoomInIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </label>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            disabled={!bitmap || busy}
            onClick={async () => {
              if (!bitmap || !crop) return;
              try {
                onConfirm(await cropToJpeg(bitmap, crop));
              } catch {
                onUnreadable();
              }
            }}
          >
            {busy ? "Saving…" : "Save picture"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
