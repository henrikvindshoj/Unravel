import { expect, it, vi } from "vitest";
import { GraphSession } from "../packages/engine/src/core/session";
import type { GraphEdit } from "../packages/engine/src/index";

const a = { type: "customer", id: "001" },
  b = { type: "device", id: "001" };
const edge = {
  from: a,
  to: b,
  key: { type: "uses", id: "e" },
  record: { amount: 50 },
};
const add = (key = a): GraphEdit => ({
  operation: "upsertEntity",
  entity: { key, record: {} },
});
const connect: GraphEdit = {
  operation: "upsertRelationship",
  relationship: edge,
};
const seed = [add(), add(b), connect];

it("retains the last 100 commands by default and supports custom depth", () => {
  for (const depth of [100, 2, 0]) {
    const graph = new GraphSession(depth === 100 ? {} : { depth });
    for (let i = 0; i < 103; i++) graph.upsertEntity({ key: a, record: { i } });
    for (let i = 0; i < depth; i++) expect(graph.undo()).toBe(true);
    expect(graph.undo()).toBe(false);
    expect(graph.snapshot().entities[0]?.record.i).toBe(102 - depth);
  }
  expect(() => new GraphSession({ depth: 1.2 })).toThrow(RangeError);
  expect(() => new GraphSession({ maxBytes: -1 })).toThrow(RangeError);
});

it("charges UTF-8 bytes across undo and redo, evicts oldest and warns about oversized barriers", async () => {
  const sample = new GraphSession();
  const one = { key: a, record: { name: "Å" } };
  sample.upsertEntity(one);
  const size = sample.history.bytes;
  const graph = new GraphSession({ maxBytes: size * 2 });
  for (const id of ["001", "002", "003"])
    graph.upsertEntity({ ...one, key: { ...a, id } });
  expect(graph.history.bytes).toBe(size * 2);
  graph.undo();
  graph.undo();
  expect(graph.undo()).toBe(false);
  expect(graph.entityKeys()).toEqual([a]);
  expect(graph.history.bytes).toBe(size * 2);
  graph.redo();
  const warn = vi.fn();
  graph.on("historyChanged", warn);
  graph.upsertEntity({ key: a, record: { name: "Å".repeat(size * 2) } });
  await Promise.resolve();
  expect(warn).toHaveBeenCalledWith({
    oversized: true,
    canUndo: false,
    canRedo: false,
    bytes: 0,
  });
  expect(graph.entityKeys()).toHaveLength(2);
  expect(graph.undo()).toBe(false);
});

it("publishes one transaction for a batch and replays local copies without fetching", async () => {
  const graph = new GraphSession();
  const change = vi.fn();
  graph.on("graphChanged", change);
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  try {
    const edits = structuredClone(seed);
    graph.batch(edits);
    const snapshot = graph.snapshot();
    edits.length = 0;
    graph.select([a]);
    expect(graph.undo()).toBe(true);
    expect(graph.selection()).toEqual([]);
    expect(graph.undo()).toBe(false);
    expect(graph.entityKeys()).toEqual([]);
    expect(graph.redo()).toBe(true);
    expect(graph.snapshot()).toEqual(snapshot);
    expect(graph.selection()).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(change).toHaveBeenCalledTimes(3);
    expect(change.mock.calls[0]![0].added).toHaveLength(3);
    expect(change.mock.calls[1]![0].removed).toHaveLength(3);
  } finally {
    fetchSpy.mockRestore();
  }
});

it("rolls back invalid batches, retains redo across no-ops and discards it on a new branch", async () => {
  const graph = new GraphSession();
  graph.batch(seed);
  graph.removeEntity(b);
  graph.undo();
  const before = graph.snapshot();
  graph.select([a]);
  const change = vi.fn();
  graph.on("graphChanged", change);
  expect(() =>
    graph.batch([{ operation: "removeEntity", key: a }, connect]),
  ).toThrow(RangeError);
  graph.removeEntity({ ...a, id: "absent" });
  graph.batch([]);
  await Promise.resolve();
  expect(change).not.toHaveBeenCalled();
  expect(graph.snapshot()).toEqual(before);
  expect(graph.selection()).toEqual([a]);
  expect(graph.history.canRedo).toBe(true);
  graph.upsertEntity({ key: b, record: { name: "new" } });
  expect(graph.redo()).toBe(false);
  graph.undo();
  expect(graph.snapshot()).toEqual(before);
  graph.clearHistory();
  expect(graph.history.bytes).toBe(0);
  expect(graph.redo()).toBe(false);
});

it("restores record versions, parallel edges, a loop and insertion order on removal", () => {
  const graph = new GraphSession();
  graph.batch(seed);
  graph.upsertRelationship({ ...edge, from: b });
  graph.upsertRelationship({ ...edge, to: a });
  graph.upsertRelationship({ ...edge, key: { ...edge.key, id: "parallel" } });
  const before = graph.snapshot();
  const old = graph.upsertRelationship({ ...edge, record: { amount: 90 } })!;
  old.record.amount = 0;
  graph.removeRelationship(edge);
  graph.undo();
  expect(graph.snapshot().relationships[0]?.record.amount).toBe(90);
  graph.undo();
  expect(graph.snapshot()).toEqual(before);
  const removed = graph.removeEntity(a)!;
  removed.relationships.length = 0;
  graph.undo();
  expect(graph.snapshot()).toEqual(before);
  graph.redo();
  expect(graph.snapshot().relationships).toHaveLength(1);
});

it("keeps the original order through repeated redo and partial rewind", () => {
  const graph = new GraphSession();
  graph.batch(seed);
  const original = graph.snapshot();
  graph.removeEntity(b);
  graph.undo();
  graph.undo();
  graph.redo();
  graph.redo();
  graph.undo();
  expect(graph.snapshot()).toEqual(original);
});

it("shares graph history with group moves and restores pins across removal", () => {
  const graph = new GraphSession();
  graph.batch(seed);
  const before = [
    { key: a, x: -20, y: 90, pinned: true },
    { key: b, x: 12, y: -60, pinned: false },
  ];
  const after = before.map((card) => ({
    ...card,
    x: card.x + 98,
    y: card.y - 10,
    pinned: true,
  }));
  graph.commitLayout({ before, after });
  graph.removeEntity(a);
  expect(graph.placement(a)).toBeUndefined();
  graph.undo();
  expect(graph.placement(a)).toEqual(after[0]);
  graph.undo();
  expect([graph.placement(a), graph.placement(b)]).toEqual(before);
  graph.redo();
  expect([graph.placement(a), graph.placement(b)]).toEqual(after);
  graph.commitLayout({ before: after, after: before });
  expect(graph.redo()).toBe(false);
});

it("removes a selection in one transaction without cascading across shared or parallel edges", async () => {
  const graph = new GraphSession();
  const c = { type: "account", id: "001" },
    d = { ...c, id: "002" };
  const links = [
    edge,
    { ...edge, key: { ...edge.key, id: "parallel" } },
    { ...edge, from: b, to: a },
    { ...edge, to: a },
    { ...edge, from: b, to: c },
    { ...edge, from: c, to: d },
  ];
  graph.batch([
    add(a),
    add(b),
    add(c),
    add(d),
    ...links.map((relationship) => ({
      operation: "upsertRelationship" as const,
      relationship,
    })),
  ]);
  const original = graph.snapshot();
  const changed = vi.fn();
  graph.on("graphChanged", changed);
  graph.select([a, b]);
  expect(graph.removeSelected()).toBe(true);
  expect(graph.selection()).toEqual([]);
  expect(graph.snapshot()).toEqual({
    entities: original.entities.slice(2),
    relationships: links.slice(-1),
  });
  expect(graph.removeSelected()).toBe(false);
  await Promise.resolve();
  expect(changed).toHaveBeenCalledTimes(1);
  expect(changed.mock.calls[0]![0].removed).toHaveLength(7);
  expect(graph.undo()).toBe(true);
  expect(graph.snapshot()).toEqual(original);
  expect(graph.selection()).toEqual([]);
  expect(graph.removeSelected()).toBe(false);
  expect(graph.redo()).toBe(true);
  expect(graph.entityKeys()).toEqual([c, d]);
});

it("tracks the clean checkpoint through undo, replay, branching and eviction", () => {
  const graph = new GraphSession({ depth: 2 });
  graph.batch(seed);
  graph.markClean();
  graph.select([a]);
  expect(graph.dirty).toBe(false);
  graph.removeEntity(a);
  expect(graph.dirty).toBe(true);
  graph.undo();
  expect(graph.dirty).toBe(false);
  graph.redo();
  graph.markClean();
  graph.undo();
  graph.removeEntity(b);
  expect(graph.dirty).toBe(true);
  graph.markClean();
  for (let i = 0; i < 3; i++) graph.upsertEntity({ key: a, record: { i } });
  graph.undo();
  graph.undo();
  expect(graph.dirty).toBe(true);
  graph.clearHistory();
  expect(graph.dirty).toBe(true);
});

it.each([{ depth: 0 }, { maxBytes: 1 }])(
  "warns for edits even without retained history %j",
  (options) => {
    const graph = new GraphSession(options);
    graph.batch(seed);
    expect(graph.dirty).toBe(true);
    graph.markClean();
    expect(graph.dirty).toBe(false);
  },
);

it("clears every typed entity and connection in one reversible edit", () => {
  const graph = new GraphSession();
  graph.batch(seed);
  graph.markClean();
  graph.select([a]);
  const before = graph.snapshot();
  expect(graph.clearCanvas()).toBe(true);
  expect(graph.snapshot()).toEqual({ entities: [], relationships: [] });
  expect(graph.selection()).toEqual([]);
  expect(graph.dirty).toBe(true);
  expect(graph.clearCanvas()).toBe(false);
  expect(graph.undo()).toBe(true);
  expect(graph.snapshot()).toEqual(before);
  expect(graph.dirty).toBe(false);
  expect(graph.redo()).toBe(true);
  expect(graph.entityKeys()).toEqual([]);
});
it("keeps the graph intact if clear cannot be undone", () => {
  const graph = new GraphSession({ maxBytes: 10 });
  graph.batch(seed);
  graph.markClean();
  graph.select([b]);
  const before = graph.snapshot();
  expect(() => graph.clearCanvas()).toThrow(/undo budget/);
  expect(graph.snapshot()).toEqual(before);
  expect(graph.selection()).toEqual([b]);
  expect(graph.dirty).toBe(false);
});
