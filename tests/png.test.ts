import { expect, it } from "vitest";
import { GraphBounds } from "../packages/engine/src/renderer/camera";
import { pngViewport } from "../packages/engine/src/renderer/png";

it.each([1, 2])(
  "fits asymmetric world bounds with a 40-unit margin at %ix",
  (density) => {
    const bounds = new GraphBounds();
    bounds.include({ x: -300, y: 150 }, { width: 200, height: 100 });
    bounds.include({ x: 100, y: -80 }, { width: 240, height: 120 });
    const view = pngViewport(bounds, density);
    expect(view.zoom).toBe(density);
    expect(view.size).toEqual({ width: 700 * density, height: 420 * density });
    expect(view.worldToScreen({ x: -400, y: -140 })).toEqual({
      x: 40 * density,
      y: 40 * density,
    });
    expect(view.worldToScreen({ x: 220, y: 200 })).toEqual({
      x: 660 * density,
      y: 380 * density,
    });
  },
);
it.each([
  [1e6, 200],
  [400, 1e6],
  [1e6, 1e6],
  [8000, 2000],
])("scales %i by %i below interactive zoom when necessary", (width, height) => {
  const bounds = new GraphBounds();
  bounds.include({ x: 0, y: 0 }, { width, height });
  const view = pngViewport(bounds, 2);
  expect(view.size.width * view.size.height).toBeLessThanOrEqual(16000000);
  expect(Math.max(view.size.width, view.size.height)).toBeLessThanOrEqual(8192);
  expect(view.size.width - width * view.zoom).toBeGreaterThanOrEqual(159.99);
  expect(view.size.height - height * view.zoom).toBeGreaterThanOrEqual(159.99);
});
it("refuses empty, invalid or unbounded images", () => {
  const bounds = new GraphBounds();
  expect(() => pngViewport(bounds, 1)).toThrow(RangeError);
  bounds.include({ x: 0, y: 0 }, { width: 210, height: 140 });
  expect(() => pngViewport(bounds, 0)).toThrow(RangeError);
  bounds.include({ x: Infinity, y: 123 });
  expect(() => pngViewport(bounds, 2)).toThrow(RangeError);
});
