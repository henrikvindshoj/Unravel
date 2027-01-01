import { Viewport, type Camera, type Point, type Size } from "./viewport.js";
import type { Line } from "./relationship.js";

export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export interface Navigation {
  onChange?: (camera: Camera) => void;
  margins?: () => Insets;
  reducedMotion?: boolean;
}
export const minZoom = 0.12,
  maxZoom = 3;
const clamp = (zoom: number) => Math.min(maxZoom, Math.max(minZoom, zoom));

export function zoomAt(
  camera: Camera,
  size: Size,
  factor: number,
  focus: Point = { x: size.width / 2, y: size.height / 2 },
): Camera {
  if (!Number.isFinite(factor) || factor <= 0)
    throw new RangeError("Expected a positive zoom factor");
  const zoom = clamp(camera.zoom * factor);
  const shift = 1 / camera.zoom - 1 / zoom;
  return {
    x: camera.x + (focus.x - size.width / 2) * shift,
    y: camera.y + (focus.y - size.height / 2) * shift,
    zoom,
  };
}

export class GraphBounds {
  left = Infinity;
  top = Infinity;
  right = -Infinity;
  bottom = -Infinity;
  include({ x, y }: Point, { width, height }: Size = { width: 0, height: 0 }) {
    this.left = Math.min(this.left, x - width / 2);
    this.top = Math.min(this.top, y - height / 2);
    this.right = Math.max(this.right, x + width / 2);
    this.bottom = Math.max(this.bottom, y + height / 2);
  }
  link({ from, to, control, via, caption }: Line) {
    this.include(from);
    this.include(to);
    if (caption.width) this.include(caption, caption);
    if (via) for (const p of via) this.include(p);
    if (!control) return;
    // A quadratic reaches its extrema where the derivative of either axis vanishes.
    for (const axis of ["x", "y"] as const) {
      const t =
        (from[axis] - control[axis]) /
        (from[axis] - 2 * control[axis] + to[axis]);
      if (t > 0 && t < 1) {
        const s = 1 - t;
        this.include({
          x: s * s * from.x + 2 * s * t * control.x + t * t * to.x,
          y: s * s * from.y + 2 * s * t * control.y + t * t * to.y,
        });
      }
    }
  }
  fit(
    size: Size,
    margins: Insets = { top: 24, bottom: 24, left: 24, right: 24 },
  ): Camera {
    if (this.left === Infinity) return { x: 0, y: 0, zoom: 1 };
    const { left, right, top, bottom } = margins;
    const width = Math.max(1, size.width - left - right),
      height = Math.max(1, size.height - top - bottom);
    const zoom = clamp(
      Math.min(
        1.15,
        width / Math.max(1, this.right - this.left),
        height / Math.max(1, this.bottom - this.top),
      ),
    );
    const camera = {
      x: (this.left + this.right) / 2 + (right - left) / (2 * zoom),
      y: (this.top + this.bottom) / 2 + (bottom - top) / (2 * zoom),
      zoom,
    };
    new Viewport(size, camera);
    return camera;
  }
}
