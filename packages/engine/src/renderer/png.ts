import type { GraphBounds } from "./camera.js";
import { Viewport } from "./viewport.js";

/** A separate camera at output resolution, independent of screen zoom and DPI. */
export function pngViewport(bounds: GraphBounds, density: number) {
  const { left, right, top, bottom } = bounds;
  const width = right - left,
    height = bottom - top;
  if (!(
    width > 0 &&
    height > 0 &&
    Number.isFinite(width) &&
    Number.isFinite(height)
  ))
    throw new RangeError("Expected finite graph bounds.");
  if (density !== 1 && density !== 2)
    throw new RangeError("Expected 1× or 2× resolution.");
  const padding = 40 * density;
  // Reserve space for margins and rounding inside the 16 megapixel budget.
  const limit = 8192 - 2 * padding;
  const zoom = Math.min(
    density,
    limit / width,
    limit / height,
    Math.sqrt(14000000 / width / height),
  );
  const pixels = (length: number) =>
    Math.min(
      8192,
      Math.ceil((length * zoom) / density) * density + 2 * padding,
    );
  return new Viewport(
    { width: pixels(width), height: pixels(height) },
    { x: left + width / 2, y: top + height / 2, zoom },
  );
}

export async function renderPng(
  document: Document,
  view: Viewport,
  background: string,
  draw: (ctx: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  const { width, height } = view.size;
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable.");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    ctx.translate(view.origin.x, view.origin.y);
    ctx.scale(view.zoom, view.zoom);
    draw(ctx);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((data) => {
        if (data?.type === "image/png") resolve(data);
        else reject(new Error("PNG encoding failed."));
      }, "image/png"),
    );
    return { blob, width, height, scale: view.zoom };
  } finally {
    canvas.width = canvas.height = 0;
  }
}
