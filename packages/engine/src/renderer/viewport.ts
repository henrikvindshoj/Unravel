export interface Point {
  readonly x: number;
  readonly y: number;
}
export interface Camera extends Point {
  readonly zoom: number;
}
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** World centre and zoom projected into canvas-local CSS pixels. */
export class Viewport {
  readonly zoom: number;
  readonly origin: Point;
  constructor(
    readonly size: Size,
    camera: Camera,
  ) {
    if (
      !Number.isFinite(camera.x) ||
      !Number.isFinite(camera.y) ||
      !Number.isFinite(camera.zoom) ||
      camera.zoom <= 0
    )
      throw new RangeError("Expected a finite camera centre and positive zoom");
    this.zoom = camera.zoom;
    this.origin = {
      x: size.width / 2 - camera.x * this.zoom,
      y: size.height / 2 - camera.y * this.zoom,
    };
    if (!Number.isFinite(this.origin.x) || !Number.isFinite(this.origin.y))
      throw new RangeError("Viewport overflow");
  }

  worldToScreen({ x, y }: Point): Point {
    return {
      x: x * this.zoom + this.origin.x,
      y: y * this.zoom + this.origin.y,
    };
  }

  screenToWorld({ x, y }: Point): Point {
    return {
      x: (x - this.origin.x) / this.zoom,
      y: (y - this.origin.y) / this.zoom,
    };
  }

  /** Include partially visible nodes and their labels. Bounds are centre-based. */
  intersects(center: Point, bounds: Size): boolean {
    const { x, y } = this.worldToScreen(center);
    const dx = (bounds.width * this.zoom) / 2,
      dy = (bounds.height * this.zoom) / 2;
    return (
      this.size.width > 0 &&
      this.size.height > 0 &&
      x + dx >= 0 &&
      y + dy >= 0 &&
      x - dx <= this.size.width &&
      y - dy <= this.size.height
    );
  }
}
