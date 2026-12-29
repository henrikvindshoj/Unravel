import { it, expect } from "vitest";
import { GraphStore, type Relationship } from "../packages/engine/src/index";
import { CardScene } from "../packages/engine/src/renderer/scene";
import {
  hitsPath,
  type Line,
} from "../packages/engine/src/renderer/relationship";
import { routeRelationships } from "../packages/engine/src/renderer/routes";
import { bankingPreview } from "../apps/web/src/demo/preview";

const a = { type: "customer", id: "1" },
  b = { type: "company", id: "1" };
const links: Relationship[] = [
  [a, b],
  [a, b],
  [b, a],
  [a, a],
].map(([from, to], i) => ({
  key: { type: "payment", id: String(i) },
  from: from!,
  to: to!,
  record: { amount: i },
}));
const context = {
  measureText: (value: string) => ({ width: value.length * 6 }),
} as CanvasRenderingContext2D;

function quarter({ from, to, control }: Line) {
  const c = control!;
  return {
    x: (9 * from.x + 6 * c.x + to.x) / 16,
    y: (9 * from.y + 6 * c.y + to.y) / 16,
  };
}

it.each([0.4, 1, 3])(
  "picks all four routes independently after an update at zoom %s",
  (zoom) => {
    const graph = new GraphStore();
    for (const key of [a, b]) graph.upsertEntity({ key, record: {} });
    for (const link of links) graph.upsertRelationship(link);
    const scene = (reverse = false) =>
      new CardScene(context, {
        cards: {},
        relationships: { payment: { label: "{{amount}} DKK", directed: true } },
        position: (key) => ({ x: key.type === "customer" ? -300 : 300, y: 0 }),
        read: () => {
          const snapshot = graph.snapshot();
          if (reverse) snapshot.relationships.reverse();
          return snapshot;
        },
      });
    const before = scene();
    expect(before.lines).toHaveLength(4);
    graph.upsertRelationship({ ...links[1]!, record: { amount: 999 } });
    const after = scene(true);
    expect(after.lines).toHaveLength(4);
    for (const line of before.lines) {
      const { key } = line.description;
      const expected = {
        ...line.description,
        label: key.id === "1" ? "999 DKK" : line.description.label,
      };
      expect(after.relationshipAt(line.caption, zoom)).toEqual(expected);
      const point = quarter(line);
      expect(after.relationshipAt(point, zoom)).toEqual(expected);
      expect(
        hitsPath(
          line,
          {
            x: (line.from.x + line.to.x) / 2,
            y: (line.from.y + line.to.y) / 2,
          },
          zoom,
        ),
      ).toBe(false);
      expect(
        after.lines.find((l) => l.description.key.id === key.id)?.control,
      ).toEqual(line.control);
    }
  },
);

it("keeps typed endpoints and reverse keys distinct and nests multiple loops", () => {
  const reverse = { ...links[0]!, from: b, to: a };
  const loop = { ...links[3]!, key: { type: "another", id: "3" } };
  const routes = routeRelationships([...links, reverse, loop]);
  expect(routes.size).toBe(6);
  expect(routes.get(loop)?.lane).not.toBe(routes.get(links[3]!)?.lane);
  const lanes = [...routes]
    .filter(([, r]) => !r.loop)
    .map(([link, r]) => (link.from === a ? r.lane : -r.lane));
  expect(new Set(lanes).size).toBe(4);
});
it("derives the loop from a real outgoing and returning pair without adding a payment", () => {
  const { views, results } = bankingPreview();
  const view = views.find((v) => v.name === "Parallel transfers")!;
  expect(view.links.map((l) => [l.key.id, l.from.id, l.to.id])).toEqual([
    ["P420", "U122", "U199"],
    ["P672", "U199", "U122"],
    ["P1547", "U199", "U122"],
    ["P420 + P672", "U122", "U122"],
  ]);
  expect(results.filter((r) => r.card.key.type === "payment")).toHaveLength(
    1500,
  );
});
