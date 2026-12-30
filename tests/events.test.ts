// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Unravel, type GraphEvents } from "../packages/engine/src/index";

const a = { type: "entity", id: "001" };
const b = { type: "entity", id: "002" };
const relationship = { key: { type: "connection", id: "abc" }, from: a, to: b };
const link = { ...relationship, record: { amount: 50 } };
const disconnect = vi.fn();

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect = disconnect;
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  document.body.replaceChildren();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mount() {
  const container = document.createElement("section");
  document.body.append(container);
  const engine = new Unravel({ container });
  await engine.initialize();
  return engine;
}

it("isolates mounted engines and cancels pending callbacks when disposed", async () => {
  const left = await mount(),
    right = await mount();
  await left.initialize();
  expect(document.querySelectorAll("canvas")).toHaveLength(2);
  const first = vi.fn(),
    second = vi.fn();
  left.on("graphChanged", first);
  right.on("graphChanged", second);
  left.graph.upsertEntity({ key: a, record: {} });
  right.graph.upsertEntity({ key: b, record: {} });
  expect(first).not.toHaveBeenCalled();
  left.dispose();
  left.dispose();
  await Promise.resolve();
  expect(disconnect).toHaveBeenCalledTimes(1);
  expect(document.querySelectorAll("canvas")).toHaveLength(1);
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledExactlyOnceWith({
    transactionId: 1,
    added: [b],
    changed: [],
    removed: [],
  });
  expect(right.graph.snapshot().entities).toEqual([{ key: b, record: {} }]);
  expect(() => left.on("graphChanged", first)).toThrow(/disposed/);
  expect(() => left.graph.upsertEntity({ key: a, record: {} })).toThrow(
    /disposed/,
  );
  expect(() => left.setTheme("light")).toThrow(/disposed/);
  await expect(left.initialize()).rejects.toThrow(/disposed/);
  right.dispose();
});

it("unsubscribes one registration at a time and never replays to late listeners", async () => {
  const engine = await mount();
  const listener = vi.fn(),
    late = vi.fn();
  const off = engine.on("graphChanged", listener);
  const other = engine.on("graphChanged", listener);
  engine.graph.upsertEntity({ key: a, record: {} });
  off();
  off();
  engine.on("graphChanged", late);
  await Promise.resolve();
  expect(listener).toHaveBeenCalledTimes(1);
  expect(late).not.toHaveBeenCalled();
  other();
  engine.graph.removeEntity(a);
  await Promise.resolve();
  expect(listener).toHaveBeenCalledTimes(1);
  expect(late).toHaveBeenCalledTimes(1);
  engine.dispose();
});

it("delivers ordered transaction deltas and only discovers new links", async () => {
  const engine = await mount();
  const changes: GraphEvents["graphChanged"][] = [];
  const order: string[] = [];
  engine.on("graphChanged", (event) => {
    changes.push(event);
    order.push("change " + event.transactionId);
  });
  engine.on("relationshipDiscovered", (event) =>
    order.push("discovery " + event.transactionId),
  );
  const { graph } = engine;
  graph.upsertEntity({ key: a, record: {} });
  graph.upsertEntity({ key: b, record: {} });
  graph.upsertRelationship(link);
  graph.upsertRelationship({ ...link, record: { amount: 60 } });
  graph.removeEntity(a);
  graph.removeEntity(a);
  await Promise.resolve();
  expect(order).toEqual([
    "change 1",
    "change 2",
    "change 3",
    "discovery 3",
    "change 4",
    "change 5",
  ]);
  expect(changes[2]?.added).toEqual([relationship]);
  expect(changes[3]?.changed).toEqual([relationship]);
  expect(changes[4]?.removed).toEqual([a, relationship]);
  expect(graph.snapshot().relationships).toEqual([]);
  engine.dispose();
});

it("normalizes selection and prunes removed keys without changing selection on failure", async () => {
  const engine = await mount();
  const events: GraphEvents["entitySelected"][] = [];
  engine.on("entitySelected", (event) => events.push(event));
  const { graph } = engine;
  for (const key of [a, b]) graph.upsertEntity({ key, record: {} });
  graph.select([a, { ...a }, b]);
  expect(() => graph.select([a, { type: "missing", id: "1" }])).toThrow(
    RangeError,
  );
  graph.select([a, b]);
  graph.removeEntity(b);
  graph.select([]);
  await Promise.resolve();
  expect(events).toEqual([
    { keys: [a, b], primary: b },
    { keys: [a], primary: a },
    { keys: [], primary: null },
  ]);
  engine.dispose();
});

it("reports safe errors and never publishes failed mutations", async () => {
  const engine = await mount();
  const changes = vi.fn(),
    errors = vi.fn();
  engine.on("graphChanged", changes);
  engine.on("graphError", errors);
  expect(() => engine.graph.upsertRelationship(link)).toThrow(RangeError);
  expect(() =>
    engine.graph.upsertEntity({
      key: { type: "", id: "1" },
      record: { private: "hidden" },
    }),
  ).toThrow(TypeError);
  await Promise.resolve();
  expect(changes).not.toHaveBeenCalled();
  expect(errors.mock.calls).toEqual([
    [{ operation: "upsertRelationship", category: "missing-entity" }],
    [{ operation: "upsertEntity", category: "invalid-input" }],
  ]);
  engine.dispose();
});

it("isolates payload copies and listener errors, including rejected promises", async () => {
  const engine = await mount();
  const errors = vi.fn();
  const seen: number[] = [];
  engine.on("graphError", errors);
  engine.on("graphError", () => {
    throw new Error("handler failed");
  });
  engine.on("relationshipDiscovered", (event) => {
    event.relationship.record.amount = 100;
    throw new Error("private");
  });
  engine.on("relationshipDiscovered", async () => {
    throw new Error("async failure");
  });
  engine.on("relationshipDiscovered", (event) =>
    seen.push(Number(event.relationship.record.amount)),
  );
  const { graph } = engine;
  for (const key of [a, b]) graph.upsertEntity({ key, record: {} });
  const input = { ...link, record: { amount: 50 } };
  graph.upsertRelationship(input);
  input.record.amount = 70;
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(seen).toEqual([50]);
  expect(graph.snapshot().relationships).toEqual([link]);
  expect(errors).toHaveBeenCalledTimes(2);
  expect(errors).toHaveBeenCalledWith({
    operation: "listener",
    category: "listener-failed",
  });
  engine.dispose();
});

it("stops delivery when a callback disposes the engine", async () => {
  const engine = await mount();
  const late = vi.fn();
  engine.on("graphChanged", () => engine.dispose());
  engine.on("graphChanged", late);
  engine.graph.upsertEntity({ key: a, record: {} });
  await Promise.resolve();
  expect(late).not.toHaveBeenCalled();
});

it("queues edits made during notification behind all listeners of the first edit", async () => {
  const engine = await mount();
  const { graph } = engine;
  for (const key of [a, b]) graph.upsertEntity({ key, record: {} });
  graph.upsertRelationship(link);
  const calls: string[] = [];
  engine.on("graphChanged", (event) => {
    calls.push("first " + event.transactionId);
    if (event.removed.length) {
      graph.upsertEntity({ key: a, record: { edited: true } });
    }
  });
  engine.on("graphChanged", (event) =>
    calls.push("second " + event.transactionId),
  );
  graph.removeRelationship(relationship);
  graph.removeRelationship(relationship);
  await Promise.resolve();
  await Promise.resolve();
  expect(calls).toEqual(["first 4", "second 4", "first 5", "second 5"]);
  engine.dispose();
});

it("keeps typed selections distinct and isolates returned keys", async () => {
  const engine = await mount();
  const other = { ...a, type: "another" };
  for (const key of [a, other]) engine.graph.upsertEntity({ key, record: {} });
  engine.graph.select([a, other, a]);
  const snapshot = engine.graph.selection();
  snapshot.splice(0, 1);
  expect(engine.graph.selection()).toEqual([a, other]);
  engine.dispose();
});

it("discovers only fresh links between existing endpoints, never their replay", async () => {
  const engine = await mount();
  const discovered = vi.fn();
  engine.on("relationshipDiscovered", discovered);
  const { graph } = engine;
  graph.upsertEntity({ key: a, record: {} });
  graph.batch([
    { operation: "upsertEntity", entity: { key: b, record: {} } },
    { operation: "upsertRelationship", relationship: link },
  ]);
  await Promise.resolve();
  expect(discovered).not.toHaveBeenCalled();
  const parallel = { ...link, key: { ...link.key, id: "second" } };
  graph.upsertRelationship(parallel);
  graph.upsertRelationship({ ...parallel, record: { amount: 4 } });
  engine.undo();
  engine.undo();
  engine.redo();
  graph.removeEntity(a);
  engine.undo();
  await Promise.resolve();
  expect(discovered).toHaveBeenCalledTimes(1);
  expect(discovered).toHaveBeenCalledWith({
    transactionId: 3,
    relationship: parallel,
  });
  expect(graph.snapshot().relationships).toHaveLength(2);
  engine.dispose();
});
