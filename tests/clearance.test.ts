import { expect, it } from "vitest";
import { ForceLayout } from "../packages/engine/src/layout/force";
import { CardScene } from "../packages/engine/src/renderer/scene";

it("reheats and clears a new obstruction while retaining fixed endpoints", () => {
  const layout = new ForceLayout(42, 24, 14);
  const bounds = { width: 180, height: 100 };
  const ends = [-400, 400].map((x, i) => ({
    id: String(i),
    bounds,
    target: { x, y: 0 },
    fixed: true,
  }));
  const edges = [{ from: "0", to: "1", labelWidth: 70 }];
  layout.update(ends, edges);
  for (let i = 0; i < 120; i++) layout.tick();
  expect(layout.active).toBe(false);
  layout.update(
    [...ends, { id: "block", bounds, target: { x: 0, y: 0 } }],
    edges,
  );
  expect(layout.active).toBe(true);
  for (let i = 0; i < 120; i++) layout.tick();
  expect(Math.abs(layout.position("block").y)).toBeGreaterThan(50);
  for (const end of ends) expect(layout.position(end.id)).toEqual(end.target);
  expect(layout.active).toBe(false);
  layout.dispose();
});

function sceneAt(positions: number[][]) {
  const entities = positions.map((_, i) => ({
    key: { type: "card", id: String(i) },
    record: {},
  }));
  const relationships = [
    {
      key: { type: "link", id: "1" },
      record: {},
      from: entities[0]!.key,
      to: entities[1]!.key,
    },
  ];
  return new CardScene(
    {
      measureText: (value: string) => ({ width: value.length * 8 }),
    } as CanvasRenderingContext2D,
    {
      cards: {},
      relationships: { link: { label: "Opened", directed: true } },
      physics: { seed: 42, connectionSpacing: 14, fixed: () => true },
      position: (_, i) => ({ x: positions[i]![0]!, y: positions[i]![1]! }),
      read: () => ({ entities, relationships }),
    },
  );
}
it("keeps a clear path straight and curves around a pinned obstruction", () => {
  const ends = [
    [-400, 0],
    [400, 0],
  ];
  expect(sceneAt(ends).lines[0]!.control).toBeUndefined();
  const scene = sceneAt([...ends, [0, 0]]);
  const line = scene.lines[0]!;
  expect(line.control).toBeDefined();
  expect(scene.relationshipAt(line.caption, 1)?.key.id).toBe("1");
  expect(scene.hit(line.caption)).toBeUndefined();
});
it("routes around a wall of pins and picks the resulting bends", () => {
  const scene = sceneAt([
    [-550, 0],
    [550, 0],
    ...Array.from({ length: 41 }, (_, i) => [0, (i - 20) * 80]),
  ]);
  const line = scene.lines[0]!;
  expect(line.via?.length).toBeGreaterThan(1);
  for (const point of line.via!)
    expect(scene.relationshipAt(point, 1)?.key.id).toBe("1");
});
