import { expect, it } from "vitest";
import { createPerformanceGraph } from "./graph";

it.each([
  ["mvp", 1000, 3000],
  ["exploratory", 10000, 30000],
] as const)(
  "%s produces a connected graph with unique, valid directed links",
  (scale, count, edges) => {
    const graph = createPerformanceGraph(scale);
    const { entities, links } = graph;
    expect(entities).toHaveLength(count);
    expect(links).toHaveLength(edges);
    const ids = new Set(entities.map((e) => e.id));
    expect(ids.size).toBe(count);
    expect(new Set(links.map((l) => l.id)).size).toBe(edges);
    const pairs = new Set(links.map((l) => l.from + ":" + l.to));
    expect(pairs.size).toBe(edges);
    expect(
      links.every((l) => ids.has(l.from) && ids.has(l.to) && l.from !== l.to),
    ).toBe(true);
    expect(
      entities.every((e, i) =>
        pairs.has(e.id + ":" + entities[(i + 1) % count]!.id),
      ),
    ).toBe(true);
    expect(
      JSON.stringify(createPerformanceGraph(scale, 42)) ===
        JSON.stringify(graph),
    ).toBe(true);
    const other = createPerformanceGraph(scale, 43);
    expect(other.links.some((l, i) => l.to !== links[i]?.to)).toBe(true);
  },
);

it.each([0, 0xffffffff])("accepts boundary seed %i", (seed) => {
  expect(createPerformanceGraph("mvp", seed).seed).toBe(seed);
});
it.each([-1, 1.5, NaN, 2 ** 32])("rejects invalid seed %s", (seed) => {
  expect(() => createPerformanceGraph("mvp", seed)).toThrow(RangeError);
});
