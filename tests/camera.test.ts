import { expect, it } from "vitest";
import {
  GraphBounds,
  zoomAt,
  minZoom,
  maxZoom,
} from "../packages/engine/src/renderer/camera";
import { Viewport } from "../packages/engine/src/renderer/viewport";
import { measureRelationship } from "../packages/engine/src/renderer/relationship";
const size = { width: 1033, height: 785 };
const camera = { x: -124, y: 253, zoom: 1.13 };
it.each([0.001, 0.75, 1, 1.3, 1e4])(
  "preserves the pointer's world coordinates for zoom factor %s",
  (factor) => {
    const focus = { x: 83.25, y: 496.2 };
    const before = new Viewport(size, camera).screenToWorld(focus);
    const next = zoomAt(camera, size, factor, focus);
    expect(next.zoom).toBe(
      Math.min(maxZoom, Math.max(minZoom, camera.zoom * factor)),
    );
    const after = new Viewport(size, next).screenToWorld(focus);
    expect(after.x).toBeCloseTo(before.x, 10);
    expect(after.y).toBeCloseTo(before.y, 10);
  },
);
it("keeps the centre for toolbar zoom and rejects invalid factors", () => {
  expect(zoomAt(camera, size, 4)).toEqual({ ...camera, zoom: 3 });
  for (const factor of [0, -1, Infinity, NaN])
    expect(() => zoomAt(camera, size, factor)).toThrow(RangeError);
});
it("fits cards between asymmetric toolbar insets", () => {
  const bounds = new GraphBounds();
  bounds.include({ x: -300, y: -500 }, { width: 200, height: 200 });
  bounds.include({ x: 100, y: 300 }, { width: 200, height: 200 });
  const margins = { top: 110, bottom: 175, left: 35, right: 210 };
  const view = new Viewport(size, bounds.fit(size, margins));
  const top = view.worldToScreen({ x: -400, y: -600 });
  const bottom = view.worldToScreen({ x: 200, y: 400 });
  expect(top.y).toBeCloseTo(margins.top);
  expect(bottom.y).toBeCloseTo(size.height - margins.bottom);
  expect((top.x + bottom.x) / 2).toBeCloseTo(
    (size.width + margins.left - margins.right) / 2,
  );
});
it("includes self-loop extrema and label bounds", () => {
  const key = { type: "a", id: "1" };
  const box = { center: { x: 0, y: 0 }, model: { width: 200, height: 100 } };
  const loop = measureRelationship(
    { key, from: key, to: key, record: {} },
    box,
    box,
    { label: "Return" },
    () => 300,
    { loop: true, lane: 0 },
  )!;
  const bounds = new GraphBounds();
  bounds.include(box.center, box.model);
  bounds.link({ ...loop, caption: { ...loop.caption, width: 0 } });
  expect(bounds.top).toBeCloseTo(-150);
  bounds.link(loop);
  expect(bounds.top).toBeCloseTo(-160);
  expect(bounds.right).toBeCloseTo(156);
});
it("resets empty graphs and bounds extreme fits", () => {
  const bounds = new GraphBounds();
  expect(bounds.fit(size)).toEqual({ x: 0, y: 0, zoom: 1 });
  bounds.include({ x: 2, y: 4 });
  expect(bounds.fit(size).zoom).toBe(1.15);
  bounds.include({ x: 1e6, y: 1e6 });
  expect(bounds.fit(size).zoom).toBe(minZoom);
});
