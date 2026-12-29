import { expect, it } from "vitest";
import { ForceLayout } from "../packages/engine/src/layout/force";
import {
  separateCards,
  type Bounds,
} from "../packages/engine/src/layout/collision";
import { CardScene } from "../packages/engine/src/renderer/scene";
import {
  bankingPreview,
  cards,
  relationships,
} from "../apps/web/src/demo/preview";

type Box = { x: number; y: number; bounds: Bounds; fixed?: boolean };
function conflicts(boxes: Box[], gap: number) {
  const result: number[][] = [];
  for (const [i, a] of boxes.entries())
    for (let j = 0; j < i; j++) {
      const b = boxes[j]!;
      if (a.fixed && b.fixed) continue;
      if (
        Math.abs(a.x - b.x) + 1e-7 <
          (a.bounds.width + b.bounds.width) / 2 + gap &&
        Math.abs(a.y - b.y) + 1e-7 <
          (a.bounds.height + b.bounds.height) / 2 + gap
      )
        result.push([i, j]);
    }
  return result;
}
const bounds = { width: 200, height: 100 };
it("separates along the shallow axis and leaves already spaced rectangles alone", () => {
  const a = { x: -110, y: 10, bounds },
    b = { x: 100, y: 10, bounds };
  separateCards([a, b], 10, true);
  expect(a.x).toBe(-110);
  separateCards([a, b], 24, true);
  expect(a.y).toBe(10);
  expect(b.y).toBe(10);
  expect(a.x + b.x).toBeCloseTo(-10);
  expect(conflicts([a, b], 24)).toEqual([]);
});
it("escapes a gap too narrow for a movable card between fixed cards", () => {
  const left = { x: -170, y: 0, bounds, fixed: true },
    right = { ...left, x: 170 };
  const middle = { x: 0, y: 0, bounds };
  const boxes = [left, middle, right];
  separateCards(boxes, 24, true);
  expect(conflicts(boxes, 24)).toEqual([]);
  expect([left.x, right.x]).toEqual([-170, 170]);
  expect(Math.abs(middle.y)).toBeGreaterThanOrEqual(124);
});
it.each([-1, Infinity, NaN])("rejects invalid spacing %s", (gap) => {
  expect(() => new ForceLayout(0, gap)).toThrow(RangeError);
});
it("settles a dense graph, remeasures enlarged cards and never moves fixed nodes", () => {
  const layout = new ForceLayout(42, 32);
  const target = { x: -70, y: 42 };
  const vertices = Array.from({ length: 64 }, (_, i) => ({
    id: String(i),
    target,
    fixed: i < 2,
    bounds: { width: 176 + (i % 5) * 24, height: 76 + (i % 7) * 23 },
  }));
  const edges = vertices.slice(1).map((v) => ({ from: "0", to: v.id }));
  for (const batch of [
    vertices,
    vertices.map((v) => ({ ...v, bounds: { width: 280, height: 220 } })),
  ]) {
    layout.update(batch, edges);
    while (layout.active) {
      layout.tick();
      expect(layout.position("0")).toEqual(target);
      expect(layout.position("1")).toEqual(target);
    }
    expect(
      conflicts(
        batch.map((v) => ({ ...v, ...layout.position(v.id) })),
        32,
      ),
    ).toEqual([]);
  }
  layout.dispose();
});
it("uses actual measured card sizes for all six banking scenes and keeps the hub centred", () => {
  const ctx = {
    measureText: (value: string) => ({ width: value.length * 8 }),
  } as CanvasRenderingContext2D;
  for (const view of bankingPreview().views) {
    const layout = new ForceLayout(42);
    const scene = new CardScene(
      ctx,
      {
        cards,
        relationships,
        position: (key) => view.positions.get(key.id)!,
        physics: {
          seed: 42,
          fixed: (key) => view.name === "Customer hub" && key.id === "U101",
        },
        read: () => ({ entities: view.entities, relationships: view.links }),
      },
      layout,
    );
    while (layout.active) layout.tick();
    scene.reposition();
    expect(
      conflicts(
        scene.nodes.map((n) => ({ ...n.center, bounds: n.model })),
        24,
      ),
      view.name,
    ).toEqual([]);
    if (view.name === "Customer hub") {
      expect(scene.hit({ x: 0, y: 0 })?.key.id).toBe("U101");
      expect(scene.lines).toHaveLength(8);
    }
    layout.dispose();
  }
});
