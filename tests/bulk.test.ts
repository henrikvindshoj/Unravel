import { expect, it, vi } from "vitest";
import { Unravel, type Configuration } from "../packages/engine/src/index";
import { bankingPreview, configuration } from "../apps/web/src/demo/preview";
const preview = bankingPreview();
const config = configuration as Configuration;
const customers = preview.views[0]!.entities.filter(
  (e) => e.key.type === "customer",
);
const parents = customers.map((e) => e.key);
function setup() {
  const engine = new Unravel({ container: {} as HTMLElement });
  const connector = preview.connector();
  const calls = vi.spyOn(connector, "execute");
  engine.registerConnector("mock", connector);
  for (const e of customers) engine.graph.upsertEntity(e);
  return { engine, calls, graph: engine.graph };
}
it("consolidates a shared device, keeps both links and replays both cursors offline", async () => {
  const { engine, graph, calls } = setup();
  const progress = () =>
    parents.map(
      (key) => engine.expansion(config, key, "connections").progress?.loaded,
    );
  const report = await engine.expandMany(
    config,
    [...parents, parents[0]!],
    "connections",
  );
  expect(report).toEqual({ changes: 7, failures: [] });
  expect(calls).toHaveBeenCalledTimes(2);
  expect(progress()).toEqual([1, 1]);
  const full = graph.snapshot();
  expect(full.entities).toHaveLength(5);
  expect(full.relationships.filter((r) => r.to.id === "D001")).toHaveLength(2);
  engine.undo();
  expect(graph.entityKeys()).toEqual(parents);
  expect(progress()).toEqual([undefined, undefined]);
  engine.redo();
  expect(graph.snapshot()).toEqual(full);
  expect(progress()).toEqual([1, 1]);
  expect(calls).toHaveBeenCalledTimes(2);
});
it("retries just the failed parent at its original page and keeps the successful page", async () => {
  const { engine, graph, calls } = setup();
  await engine.expandMany(config, parents, "connections");
  calls.mockClear();
  calls.mockResolvedValueOnce({ status: 503, data: "private error" });
  const result = await engine.expandMany(config, parents, "payments");
  expect(result.failures).toEqual([
    { parent: parents[0], message: "The service is temporarily unavailable." },
  ]);
  expect(graph.entityKeys()).toHaveLength(15);
  calls.mockClear();
  await engine.expandMany(
    config,
    result.failures.map((f) => f.parent),
    "payments",
  );
  expect(calls).toHaveBeenCalledTimes(1);
  expect(calls.mock.calls[0]![0].variables?.id).toBe("U101");
  expect(graph.entityKeys()).toHaveLength(25);
  await engine.expandMany(config, parents, "payments");
  expect(graph.entityKeys()).toHaveLength(39);
  engine.undo();
  expect(graph.entityKeys()).toHaveLength(25);
  engine.undo();
  expect(graph.entityKeys()).toHaveLength(15);
});
it("bounds the queue and skips a queued parent removed and restored during the request", async () => {
  const { engine, graph, calls } = setup();
  const keys = Array.from({ length: 9 }, (_, i) => ({
    type: "customer",
    id: "C" + i,
  }));
  keys.forEach((key) => graph.upsertEntity({ key, record: { id: key.id } }));
  let active = 0,
    peak = 0;
  calls.mockImplementation(async () => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    return { status: 200, data: [] };
  });
  const run = engine.expandMany(config, keys, "connections");
  const last = keys.at(-1)!;
  graph.removeEntity(last);
  engine.undo();
  expect((await run).failures.map((f) => f.parent)).toEqual([last]);
  expect(peak).toBe(4);
  expect(calls).toHaveBeenCalledTimes(8);
});
it("rejects mixed selections before dispatch and cancels staged pages without consuming a cursor", async () => {
  const { engine, graph, calls } = setup();
  await expect(
    engine.expandMany(
      config,
      [...parents, { type: "device", id: "D001" }],
      "connections",
    ),
  ).rejects.toThrow();
  expect(calls).not.toHaveBeenCalled();
  const controller = new AbortController();
  const execute = preview.connector().execute;
  calls.mockImplementation(async (req, signal) =>
    req.variables?.id === "U103" ? new Promise(() => {}) : execute(req, signal),
  );
  const run = engine.expandMany(config, parents, "payments", controller.signal);
  await vi.waitFor(() => expect(calls).toHaveBeenCalledTimes(2));
  await new Promise((resolve) => setTimeout(resolve, 0));
  controller.abort();
  await expect(run).rejects.toMatchObject({ name: "AbortError" });
  expect(graph.entityKeys()).toEqual(parents);
  for (const key of parents) {
    const session = engine.expansion(config, key, "payments");
    expect(session.pending).toBe(false);
    expect(session.progress).toBeUndefined();
  }
});
