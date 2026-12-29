import { expect, it } from "vitest";
import { Viewport } from "../packages/engine/src/renderer/viewport";

const size = { width: 1025, height: 769 };
it.each([0.125, 0.75, 1, 1.5, 4])(
  "round trips world and screen coordinates at zoom %f",
  (zoom) => {
    const camera = { x: -120.25, y: 91.75, zoom };
    const view = new Viewport(size, camera);
    expect(view.worldToScreen(camera)).toEqual({ x: 512.5, y: 384.5 });
    const p = { x: -23.71, y: 802.36 };
    const results = [
      view.screenToWorld(view.worldToScreen(p)),
      view.worldToScreen(view.screenToWorld(p)),
    ];
    for (const result of results) {
      expect(result.x).toBeCloseTo(p.x, 9);
      expect(result.y).toBeCloseTo(p.y, 9);
    }
  },
);
it.each([0, -1, NaN, Infinity])("rejects zoom %f", (zoom) => {
  expect(() => new Viewport(size, { x: 0, y: 0, zoom })).toThrow(RangeError);
});
it("culls only fully offscreen bounds on all sides after pan and zoom", () => {
  const view = new Viewport(
    { width: 200, height: 100 },
    { x: 10, y: -5, zoom: 2 },
  );
  const bounds = { width: 20, height: 10 };
  for (const sign of [-1, 1]) {
    expect(view.intersects({ x: 10 + 59 * sign, y: -5 }, bounds)).toBe(true);
    expect(view.intersects({ x: 10 + 61 * sign, y: -5 }, bounds)).toBe(false);
    expect(view.intersects({ x: 10, y: -5 + 29 * sign }, bounds)).toBe(true);
    expect(view.intersects({ x: 10, y: -5 + 31 * sign }, bounds)).toBe(false);
  }
});
