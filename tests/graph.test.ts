import { expect, it } from "vitest";
import { GraphStore, type GraphKey } from "../packages/engine/src/index";
import { createPerformanceGraph } from "./performance/graph";

const a = { type: "person", id: "001" };
const b = { type: "person", id: "1" };
const c = { type: "company", id: "001" };
function populated() {
  const graph = new GraphStore();
  for (const key of [a, b, c])
    graph.upsertEntity({ key, record: { name: "Same name" } });
  return graph;
}
function edge(from: GraphKey, to: GraphKey, id = "1", type = "transfer") {
  return { key: { type, id }, from, to, record: { amount: 50 } };
}

it("preserves type, leading zeroes and delimiter boundaries", () => {
  const graph = populated();
  for (const key of [
    { type: "one:two", id: "three" },
    { type: "one", id: "two:three" },
  ]) {
    graph.upsertEntity({ key, record: {} });
  }
  expect(graph.entityCount).toBe(5);
  expect(
    graph
      .snapshot()
      .entities.map((e) => e.key)
      .slice(0, 3),
  ).toEqual([a, b, c]);
});

it("replaces a record without duplicating its identity or detaching links", () => {
  const graph = populated();
  const link = edge(a, b);
  expect(graph.upsertRelationship(link)).toBeUndefined();
  expect(
    graph.upsertEntity({ key: { ...a }, record: { name: "Updated" } })?.record,
  ).toEqual({ name: "Same name" });
  expect(graph.getEntity(a)?.record).toEqual({ name: "Updated" });
  expect(graph.upsertRelationship({ ...link, record: { amount: 70 } })).toEqual(
    link,
  );
  expect(graph.entityCount).toBe(3);
  expect(graph.relationshipCount).toBe(1);
  expect(graph.incidentRelationships(a)).toEqual(
    graph.incidentRelationships(b),
  );
  expect(graph.incidentRelationships(a)).toHaveLength(1);
  expect(graph.getRelationship(link)?.record).toEqual({ amount: 70 });
});

it("identifies each link by type, ID and ordered endpoints", () => {
  const graph = populated();
  const links = [
    edge(a, b),
    edge(a, b, "2"),
    edge(a, b, "1", "refund"),
    edge(b, a),
    edge(a, c),
  ];
  for (const link of links) graph.upsertRelationship(link);
  expect(graph.snapshot().relationships).toEqual(links);
  expect(graph.removeRelationship(edge(a, b))).toEqual(links[0]);
  expect(graph.removeRelationship(edge(a, b))).toBeUndefined();
  expect(graph.getRelationship(edge(a, b))).toBeUndefined();
  expect(graph.incidentRelationships(a)).toEqual(links.slice(1));
  expect(graph.incidentRelationships(b)).toEqual(links.slice(1, 4));
});

it("removes a vertex in a cycle and its self-loop exactly once, preserving other vertices", () => {
  const graph = populated();
  for (const link of [edge(a, b), edge(b, c), edge(c, a), edge(a, a)])
    graph.upsertRelationship(link);
  expect(graph.incidentRelationships(a)).toHaveLength(3);
  expect(graph.removeEntity(a)?.relationships).toEqual([
    edge(a, b),
    edge(c, a),
    edge(a, a),
  ]);
  expect(graph.removeEntity(a)).toBeUndefined();
  expect(graph.getEntity(a)).toBeUndefined();
  expect(graph.incidentRelationships(a)).toEqual([]);
  expect(graph.incidentRelationships(c)).toEqual([edge(b, c)]);
  graph.removeEntity(b);
  expect(graph.entityCount).toBe(1);
  expect(graph.relationshipCount).toBe(0);
  expect(graph.incidentRelationships(c)).toEqual([]);
});

it("rejects dangling sources and targets without partial writes", () => {
  const graph = populated();
  const missing = { type: "missing", id: a.id };
  const before = graph.snapshot();
  for (const link of [edge(a, missing), edge(missing, a)])
    expect(() => graph.upsertRelationship(link)).toThrow(RangeError);
  expect(graph.snapshot()).toEqual(before);
  expect(graph.incidentRelationships(a)).toEqual([]);
});

it.each([
  { type: "", id: "1" },
  { type: "person", id: " " },
  { type: "person", id: 1 as unknown as string },
])("rejects an invalid key %o", (key) => {
  const graph = populated();
  expect(() => graph.upsertEntity({ key, record: {} })).toThrow(TypeError);
  expect(() => graph.upsertRelationship({ ...edge(a, b), key })).toThrow(
    TypeError,
  );
  expect(graph.relationshipCount).toBe(0);
  expect(graph.entityCount).toBe(3);
});

it("isolates caller-owned inputs, nested read results and independent stores", () => {
  const graph = populated();
  const source = { ...a };
  const link = edge(source, b);
  const nested = { details: { active: true } };
  graph.upsertEntity({ key: a, record: nested });
  graph.upsertRelationship(link);
  nested.details.active = false;
  source.id = "changed";
  graph.getEntity(a)!.record.details = null;
  graph.getRelationship(edge(a, b))!.record.amount = 0;
  graph.snapshot().relationships[0]!.record.amount = 1;
  graph.incidentRelationships(a)[0]!.record.amount = 2;
  expect(graph.getEntity(a)?.record).toEqual({ details: { active: true } });
  expect(graph.getRelationship(edge(a, b))).toEqual(edge(a, b));
  expect(populated().relationshipCount).toBe(0);
});

it("replays the complete MVP fixture without multiplying records", () => {
  const graph = new GraphStore();
  const { entities, links } = createPerformanceGraph("mvp");
  const key = (id: string) => ({ type: "entity", id });
  for (let pass = 0; pass < 2; pass++) {
    for (const e of entities)
      graph.upsertEntity({ key: key(e.id), record: { title: e.title } });
    for (const l of links)
      graph.upsertRelationship({
        key: { type: l.type, id: l.id },
        from: key(l.from),
        to: key(l.to),
        record: {},
      });
  }
  expect(graph.entityCount).toBe(1000);
  expect(graph.relationshipCount).toBe(3000);
  expect(
    entities.reduce(
      (count, e) => count + graph.incidentRelationships(key(e.id)).length,
      0,
    ),
  ).toBe(6000);
});
