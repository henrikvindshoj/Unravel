import { it, expect, vi } from "vitest";
import {
  searchSources,
  addSearchResults,
  Unravel,
  type Configuration,
  type Connector,
} from "../packages/engine/src/index";
import demo from "../apps/web/src/demo/preview.json";
function setup() {
  const config = structuredClone(demo) as Configuration;
  const engine = new Unravel({ container: {} as HTMLElement });
  const execute = vi.fn<Connector["execute"]>();
  engine.registerConnector("mock", { execute });
  const controller = new AbortController();
  return { engine, config, execute, controller };
}
it("aborts every outstanding endpoint and discards late results", async () => {
  const { engine, config, execute, controller } = setup();
  let release!: (response: { status: number; data: unknown }) => void;
  const wait = new Promise<{ status: number; data: unknown }>((r) => {
    release = r;
  });
  execute.mockImplementation(() => wait);
  const groups = searchSources(engine, config, "Alice", "", controller.signal);
  const pages = groups.map((g) => g.load());
  expect(execute).toHaveBeenCalledTimes(6);
  controller.abort();
  expect(execute.mock.calls.every(([, signal]) => signal.aborted)).toBe(true);
  release({ status: 200, data: { items: [{ id: "old" }] } });
  for (const page of pages)
    await expect(page).rejects.toMatchObject({ name: "AbortError" });
  expect(engine.graph.entityKeys()).toEqual([]);
  engine.dispose();
});
it("retries malformed rows at their original cursor and applies type scopes", async () => {
  const { engine, config, execute, controller } = setup();
  expect(
    searchSources(engine, config, "   ", "", controller.signal),
  ).toHaveLength(0);
  const sources = searchSources(
    engine,
    config,
    " café ",
    "payment",
    controller.signal,
  );
  expect(sources).toHaveLength(1);
  execute
    .mockResolvedValueOnce({
      status: 200,
      data: { items: [{ id: "1" }], cursor: "next" },
    })
    .mockResolvedValueOnce({
      status: 200,
      data: { items: [{}], cursor: "wrong" },
    })
    .mockResolvedValueOnce({ status: 200, data: { items: [{ id: "2" }] } });
  const source = sources[0]!;
  await source.load();
  await expect(source.load()).rejects.toMatchObject({ category: "malformed" });
  expect((await source.load()).results[0]!.entities[0]!.key.id).toBe("2");
  expect(execute.mock.calls[2]![0]).toMatchObject({
    variables: { query: "café" },
    parameters: { after: "next" },
  });
  engine.dispose();
});
it("adds complete multi-alias rows once, leaving existing entities untouched on undo", async () => {
  const { engine, config, execute, controller } = setup();
  const request = config.search[0]!;
  request.map = {
    entities: {
      sender: { type: "customer", path: "sender" },
      payment: { type: "payment", path: "payment" },
    },
    links: [
      {
        type: "Sent",
        id: "id",
        path: "payment",
        from: "sender",
        to: "payment",
      },
    ],
  };
  const sender = {
    key: { type: "customer", id: "001" },
    record: { id: "001", name: "Original" },
  };
  engine.graph.upsertEntity(sender);
  execute.mockResolvedValue({
    status: 200,
    data: { items: [{ sender: { id: "001" }, payment: { id: "001" } }] },
  });
  const { results } = await searchSources(
    engine,
    config,
    "one",
    "customer",
    controller.signal,
  )[0]!.load();
  const add = () =>
    addSearchResults(
      engine,
      config,
      [...results, ...results],
      controller.signal,
    );
  expect(await add()).toBe(2);
  expect(await add()).toBe(0);
  expect(engine.graph.snapshot().relationships).toHaveLength(1);
  engine.undo();
  expect(engine.graph.snapshot().entities).toEqual([sender]);
  engine.redo();
  expect(engine.graph.entityKeys()).toHaveLength(2);
  expect(execute).toHaveBeenCalledTimes(1);
  engine.dispose();
});
