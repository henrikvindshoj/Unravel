import { it, expect, vi } from "vitest";
import {
  Unravel,
  type Configuration,
  type Connector,
} from "../packages/engine/src/index";
import demo from "../apps/web/src/demo/preview.json";

const config = demo as Configuration;
const customer = (id: string) => ({
  key: { type: "customer", id },
  record: { id, name: "Old " + id },
});
const first = customer("001"),
  second = customer("002");
const link = {
  key: { type: "Sent", id: "p1" },
  record: { id: "p1", amount: 1 },
  from: first.key,
  to: second.key,
};
function setup(ids = ["001", "002"], maxBytes = 100000) {
  const engine = new Unravel({ history: { maxBytes } });
  const execute = vi
    .fn<Connector["execute"]>()
    .mockImplementation(async (req) => ({
      status: 200,
      data: { id: req.variables!.id, name: "New" },
    }));
  engine.registerConnector("mock", { execute });
  for (const id of ids) engine.graph.upsertEntity(customer(id));
  engine.graph.clearHistory();
  engine.graph.markClean();
  return { engine, execute };
}

it("updates just the mapped entity and replays without another request", async () => {
  const { engine, execute } = setup();
  expect(await engine.refresh(config, first.key)).toEqual([
    { target: first.key, status: "updated" },
  ]);
  expect(execute.mock.calls[0]![0]).toMatchObject({
    endpoint: "/records/{{id}}",
    variables: first.record,
  });
  expect(engine.graph.getEntity(second.key)).toEqual(second);
  expect(engine.undo()).toBe(true);
  expect(engine.graph.getEntity(first.key)).toEqual(first);
  expect(engine.graph.dirty).toBe(false);
  expect(engine.redo()).toBe(true);
  expect(engine.graph.getEntity(first.key)?.record.name).toBe("New");
  expect(execute).toHaveBeenCalledTimes(1);
});

it("commits only matched responses as one reversible graph change", async () => {
  const { engine, execute } = setup([
    "001",
    "002",
    "003",
    "004",
    "005",
    "006",
    "007",
    "008",
  ]);
  engine.graph.upsertRelationship(link);
  const before = engine.graph.snapshot();
  execute
    .mockResolvedValueOnce({ status: 404, data: null })
    .mockResolvedValueOnce({ status: 410, data: null })
    .mockResolvedValueOnce({ status: 200, data: [] })
    .mockResolvedValueOnce({ status: 403, data: null })
    .mockResolvedValueOnce({ status: 200, data: { id: "other" } })
    .mockResolvedValueOnce({ status: 200, data: customer("006").record });
  const result = await engine.refresh(config);
  expect(result.map((r) => r.status)).toEqual([
    "missing",
    "missing",
    "missing",
    "failed",
    "failed",
    "unchanged",
    "updated",
    "updated",
    "skipped",
  ]);
  expect(engine.graph.snapshot().entities.slice(0, 6)).toEqual(
    before.entities.slice(0, 6),
  );
  expect(engine.graph.getEntity(customer("008").key)?.record.name).toBe("New");
  expect(engine.undo()).toBe(true);
  expect(engine.graph.snapshot()).toEqual(before);
  expect(execute).toHaveBeenCalledTimes(8);
});

it("matches a relationship by both typed endpoints and never inserts adjacent records", async () => {
  const { engine, execute } = setup();
  engine.graph.upsertRelationship(link);
  const cfg = structuredClone(config);
  cfg.relationships.Sent!.refresh = {
    api: "demo",
    endpoint: "/links/{{id}}",
    map: {
      entities: {
        sender: { type: "customer", path: "a" },
        recipient: { type: "customer", path: "b" },
      },
      links: [
        {
          type: "Sent",
          id: "id",
          from: "sender",
          to: "recipient",
          path: "payment",
        },
      ],
    },
  };
  const payment = { id: "p1", amount: 2 };
  for (const id of ["003", "002"]) {
    execute.mockResolvedValueOnce({
      status: 200,
      data: { a: { id: "001" }, b: { id }, payment },
    });
    const result = await engine.refresh(cfg, link);
    expect(result[0]!.status).toBe(id === "003" ? "failed" : "updated");
  }
  expect(engine.graph.snapshot()).toEqual({
    entities: [first, second],
    relationships: [{ ...link, record: payment }],
  });
  engine.undo();
  expect(engine.graph.getRelationship(link)).toEqual(link);
});

it("cancels outstanding work and discards staged changes without disrupting redo", async () => {
  const { engine, execute } = setup(["001", "002", "003", "004", "005", "006"]);
  engine.graph.removeEntity(customer("006").key);
  engine.undo();
  const before = engine.graph.snapshot();
  const controller = new AbortController();
  execute
    .mockResolvedValueOnce({ status: 200, data: { id: "001", name: "New" } })
    .mockImplementation(() => new Promise(() => {}));
  await expect(
    engine.refresh(config, undefined, {
      signal: controller.signal,
      onProgress: () => controller.abort(),
    }),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(execute).toHaveBeenCalledTimes(4);
  expect(execute.mock.calls[1]![1].aborted).toBe(true);
  expect(engine.graph.snapshot()).toEqual(before);
  expect(engine.redo()).toBe(true);
});

it("rejects stale batches even if a removed record is restored", async () => {
  const { engine } = setup();
  const request = engine.refresh(config);
  engine.graph.removeEntity(first.key);
  engine.undo();
  await expect(request).rejects.toThrow(/changed/);
  expect(engine.graph.snapshot().entities).toEqual([first, second]);
});

it("rolls back updates that cannot be undone", async () => {
  const { engine } = setup(["001", "002"], 10);
  await expect(engine.refresh(config)).rejects.toThrow(/undo budget/);
  expect(engine.graph.snapshot().entities).toEqual([first, second]);
  expect(engine.graph.dirty).toBe(false);
});
