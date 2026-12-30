import { expect, it } from "vitest";
import { ForceLayout, type Layout } from "../packages/engine/src/layout/force";
const vertices = [{ id: "a" }, { id: "b" }];
const link = { from: "a", to: "b" };
function settle(layout: Layout) {
  let ticks = 0;
  while (layout.active && ticks < 200) {
    layout.tick();
    ticks++;
  }
  expect(layout.active).toBe(false);
  return ticks;
}
function distance(layout: Layout) {
  const a = layout.position("a"),
    b = layout.position("b");
  return Math.hypot(a.x - b.x, a.y - b.y);
}
it("replays seeded charge and springs without mutating graph inputs", () => {
  const run = (seed: number) => {
    const layout = new ForceLayout(seed);
    layout.update(vertices, [link]);
    const start = layout.position("a");
    expect(settle(layout)).toBeGreaterThan(0);
    const end = layout.position("a");
    expect(end).not.toEqual(start);
    expect(distance(layout)).toBeGreaterThan(250);
    expect(settle(layout)).toBe(0);
    layout.tick();
    expect(layout.position("a")).toEqual(end);
    layout.dispose();
    return end;
  };
  expect(run(42)).toEqual(run(42));
  expect(run(43)).not.toEqual(run(42));
  expect(vertices).toEqual([{ id: "a" }, { id: "b" }]);
  expect(link).toEqual({ from: "a", to: "b" });
});
it("reheats additions near their existing neighbour, removes stale springs and stops on disposal", () => {
  const layout = new ForceLayout(0);
  expect(layout.active).toBe(false);
  layout.update([{ id: "a" }], []);
  settle(layout);
  const original = layout.position("a");
  layout.update(vertices, [link]);
  expect(layout.active).toBe(true);
  expect(layout.position("a")).toEqual(original);
  expect(distance(layout)).toBeCloseTo(72);
  settle(layout);
  expect(distance(layout)).toBeGreaterThan(250);
  layout.update([{ id: "b" }], []);
  settle(layout);
  layout.update([], []);
  expect(layout.active).toBe(false);
  layout.update(vertices, [link]);
  layout.dispose();
  layout.tick();
  layout.update(vertices, []);
  expect(layout.active).toBe(false);
});
it("repels disconnected nodes and uses one spring per pair across directions and loops", () => {
  const run = (edges: (typeof link)[]) => {
    const layout = new ForceLayout(42);
    layout.update(vertices, edges);
    const initial = distance(layout);
    settle(layout);
    const end = distance(layout);
    expect(end).toBeGreaterThan(initial);
    layout.dispose();
    return end;
  };
  expect(run([])).not.toBeCloseTo(run([link]));
  expect(run([link, { from: "b", to: "a" }, { from: "a", to: "a" }])).toEqual(
    run([link]),
  );
});

it("holds manual pins away from the original spring target and releases them", () => {
  const layout = new ForceLayout(42);
  const pin = { x: 170, y: 210 };
  const target = { x: 0, y: 0 };
  layout.update([{ id: "a", target, fixed: true, pin }], []);
  settle(layout);
  expect(layout.position("a")).toEqual(pin);
  layout.place([{ id: "a", ...pin, pinned: false }], false);
  settle(layout);
  expect(layout.position("a")).not.toEqual(pin);
  layout.place([{ id: "a", ...pin, pinned: true }], true);
  expect(layout.active).toBe(false);
  expect(layout.position("a")).toEqual(pin);
  layout.dispose();
});

it("freezes an active simulation and defers collisions during additions, moves and unpinning", () => {
  const layout = new ForceLayout(42);
  const bounds = { width: 220, height: 150 };
  const a = { id: "a", bounds, target: { x: 0, y: 0 } };
  const b = { id: "b", bounds, target: { x: 0, y: 0 } };
  layout.update([a], []);
  layout.tick();
  layout.setPaused(true);
  const origin = layout.position("a");
  layout.update([a, b], [link]);
  expect(layout.position("a")).toEqual(origin);
  expect(layout.position("b")).toEqual(origin);
  const moved = { id: "b", x: 25, y: 18 };
  layout.place([{ ...moved, pinned: true }], false);
  layout.place([{ ...moved, pinned: false }], false);
  layout.update([a, b], [link]);
  expect(layout.active).toBe(false);
  for (let i = 0; i < 100; i++) layout.tick();
  expect(layout.position("b")).toEqual({ x: 25, y: 18 });
  expect(layout.position("a")).toEqual(origin);
  layout.place([{ ...moved, pinned: true }], true);
  expect(layout.position("a")).toEqual(origin);
  layout.setPaused(false);
  expect(settle(layout)).toBeGreaterThan(0);
  expect(layout.position("a")).not.toEqual(origin);
  expect(layout.position("b")).toEqual({ x: 25, y: 18 });
  layout.dispose();
});

it("resumes the interrupted tick sequence and leaves idle layouts idle", () => {
  const layout = new ForceLayout(7),
    reference = new ForceLayout(7);
  for (const current of [layout, reference]) {
    current.update(vertices, [link]);
    current.tick();
  }
  layout.setPaused(true);
  const start = layout.position("a");
  layout.tick();
  expect(layout.position("a")).toEqual(start);
  layout.setPaused(false);
  expect(settle(layout)).toBe(settle(reference));
  expect(layout.position("a")).toEqual(reference.position("a"));
  layout.setPaused(true);
  layout.setPaused(false);
  expect(layout.active).toBe(false);
  layout.dispose();
  reference.dispose();
});
