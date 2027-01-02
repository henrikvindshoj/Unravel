import { expect, it, vi } from "vitest";
import { Unravel, type Configuration } from "../packages/engine/src/index";
import { bankingPreview, configuration } from "../apps/web/src/demo/preview";

const preview = bankingPreview();
const parent = { type: "customer", id: "U101" };
const config = configuration as Configuration;
function setup() {
  const engine = new Unravel({ container: {} as HTMLElement });
  const connector = preview.connector();
  const calls = vi.spyOn(connector, "execute");
  engine.registerConnector("mock", connector);
  for (const entity of preview.views[0]!.entities)
    if (entity.key.type === "customer") engine.graph.upsertEntity(entity);
  const payments = engine.expansion(config, parent, "payments");
  return { engine, payments, calls };
}

it("resumes the original action after following a payment and replays one page without requests", async () => {
  const { engine, payments, calls } = setup();
  await payments.loadMore();
  expect(payments.progress).toEqual({ loaded: 10, total: 17, hasMore: true });
  expect(
    engine.expansion(config, { ...parent, id: "U103" }, "payments").progress,
  ).toBeUndefined();
  expect(engine.expansion(config, parent, "accounts").progress).toBeUndefined();
  await engine
    .expansion(config, { type: "payment", id: "P401" }, "customer")
    .loadMore();
  expect(engine.graph.getEntity({ ...parent, id: "U102" })).toBeDefined();
  const first = engine.graph.snapshot();
  expect(engine.expansion(config, { ...parent }, "payments")).toBe(payments);
  await payments.loadMore();
  const both = engine.graph.snapshot();
  expect(both.relationships).toHaveLength(18);
  expect(both.entities).toHaveLength(20);
  calls.mockClear();
  engine.undo();
  expect(engine.graph.snapshot()).toEqual(first);
  expect(payments.progress?.loaded).toBe(10);
  engine.redo();
  expect(engine.graph.snapshot()).toEqual(both);
  expect(payments.progress?.hasMore).toBe(false);
  expect(calls).not.toHaveBeenCalled();
  engine.undo();
  await payments.loadMore();
  expect(engine.graph.snapshot()).toEqual(both);
  expect(engine.redo()).toBe(false);
});

it("retries malformed results, rejects concurrent loads and retires a removed parent", async () => {
  const { engine, payments, calls } = setup();
  calls.mockResolvedValueOnce({ status: 200, data: [{}] });
  await expect(payments.loadMore()).rejects.toThrow();
  expect(payments.progress).toBeUndefined();
  const pending = payments.loadMore();
  await expect(payments.loadMore()).rejects.toThrow();
  await pending;
  expect(payments.progress?.loaded).toBe(10);
  const second = payments.loadMore();
  engine.graph.removeEntity(parent);
  engine.undo();
  await expect(second).rejects.toMatchObject({ name: "AbortError" });
  expect(engine.expansion(config, parent, "payments").progress).toBeUndefined();
  expect(engine.graph.snapshot().relationships).toHaveLength(10);
});

it("can cancel before commit and rediscover a page without adding history", async () => {
  const { engine, payments } = setup();
  const request = payments.loadMore();
  payments.cancel();
  await expect(request).rejects.toMatchObject({ name: "AbortError" });
  expect(payments.progress).toBeUndefined();
  await payments.loadMore();
  const rediscover = engine.expansion(
    structuredClone(config),
    parent,
    "payments",
  );
  expect(await rediscover.loadMore()).toBe(0);
  engine.undo();
  expect(engine.graph.snapshot().relationships).toHaveLength(0);
  expect(payments.progress).toBeUndefined();
});

it("can explicitly reload a completed action after removing a payment", async () => {
  const { engine, payments } = setup();
  await payments.loadMore();
  await payments.loadMore();
  engine.graph.removeEntity({ type: "payment", id: "P401" });
  expect(await payments.loadMore({ restart: true })).toBe(2);
  expect(payments.progress?.loaded).toBe(10);
  engine.undo();
  expect(payments.progress?.loaded).toBe(17);
});

it("reveals a connection to a visible payment without following it or fetching again on replay", async () => {
  const { engine, payments, calls } = setup();
  const payment = { type: "payment", id: "P401" };
  engine.graph.upsertEntity({ key: payment, record: { id: payment.id } });
  const discoveries = vi.fn();
  engine.on("relationshipDiscovered", discoveries);
  await payments.loadMore();
  await Promise.resolve();
  expect(discoveries).toHaveBeenCalledTimes(1);
  expect(discoveries.mock.calls[0]![0].relationship.to).toEqual(payment);
  expect(engine.graph.getEntity({ ...parent, id: "U102" })).toBeUndefined();
  expect(calls.mock.calls.map(([r]) => r.endpoint)).toEqual([
    "/customers/{{id}}/payments",
  ]);
  engine.undo();
  engine.redo();
  await Promise.resolve();
  expect(discoveries).toHaveBeenCalledTimes(1);
  expect(calls).toHaveBeenCalledTimes(1);
});

it("previews multiple pages without advancing the action and commits a subset atomically", async () => {
  const { engine, payments } = setup();
  const before = engine.graph.snapshot();
  const preview = payments.preview();
  expect((await preview.more()).choices).toHaveLength(10);
  const { choices } = await preview.more();
  expect(choices).toHaveLength(17);
  expect(engine.graph.snapshot()).toEqual(before);
  await expect(preview.add([])).rejects.toThrow();
  await preview.add([0, 16]);
  expect(engine.graph.snapshot().relationships).toHaveLength(2);
  expect(payments.progress).toBeUndefined();
  engine.undo();
  expect(engine.graph.snapshot()).toEqual(before);
  engine.redo();
  const next = payments.preview();
  expect((await next.more()).choices).toHaveLength(10);
  next.cancel();
  expect(payments.pending).toBe(false);
  await expect(next.add([0])).rejects.toThrow();
  expect(engine.graph.snapshot().relationships).toHaveLength(2);
});
it("splits a multi-link response and loads only the selected endpoints", async () => {
  const { engine } = setup();
  const picker = engine.expansion(config, parent, "connections").preview();
  const { choices } = await picker.more();
  expect(choices).toHaveLength(2);
  const i = choices.findIndex((c) => c.relationships[0]?.key.type === "Uses");
  await picker.add([i]);
  expect(engine.graph.getEntity({ type: "device", id: "D001" })).toBeDefined();
  expect(
    engine.graph.getEntity({ type: "address", id: "L001" }),
  ).toBeUndefined();
  expect(engine.graph.snapshot().relationships).toHaveLength(1);
});

it("retains shared endpoints and applies mixed changes in one undo", async () => {
  const { engine, payments } = setup();
  await payments.loadMore();
  const preview = payments.preview();
  const first = await preview.more();
  expect(first.choices).toHaveLength(10);
  await preview.more();
  await engine
    .expansion(config, { type: "payment", id: "P401" }, "customer")
    .loadMore();
  const before = engine.graph.snapshot();
  await preview.apply([14], [0, 1]);
  expect(engine.graph.getEntity({ type: "payment", id: "P401" })).toBeDefined();
  expect(
    engine.graph.getEntity(first.choices[1]!.entities[0]!.key),
  ).toBeUndefined();
  expect(payments.progress?.loaded).toBe(10);
  engine.undo();
  expect(engine.graph.snapshot()).toEqual(before);
  engine.redo();
  expect(engine.graph.snapshot().relationships).toHaveLength(10);
});

it("keeps a shared device until its last link is removed", async () => {
  const { engine } = setup();
  const other = { type: "customer", id: "U103" };
  const first = engine.expansion(config, parent, "connections").preview();
  const second = engine.expansion(config, other, "connections").preview();
  const device = { type: "device", id: "D001" };
  for (const picker of [first, second]) {
    const page = await picker.more();
    expect(page.choices[0]!.entities[0]!.key).toEqual(device);
    await picker.apply([0], []);
  }
  await first.apply([], [0]);
  expect(engine.graph.getEntity(device)).toBeDefined();
  expect(engine.graph.snapshot().relationships).toHaveLength(1);
  await second.apply([], [0]);
  expect(engine.graph.getEntity(device)).toBeUndefined();
  expect(engine.graph.getEntity(other)).toBeDefined();
  engine.undo();
  expect(engine.graph.getEntity(device)).toBeDefined();
});
