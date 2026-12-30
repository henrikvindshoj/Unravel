import { afterEach, expect, it, vi } from "vitest";
import {
  Unravel,
  createRestConnector,
  type Connector,
} from "../packages/engine/src/index";

const request = {
  api: "bank",
  endpoint: "/records",
  resultsPath: "items",
  pagination: { type: "cursor", parameter: "after", cursorPath: "cursor" },
} as const;
const first = { status: 200, data: { items: ["a"], cursor: "next" } };
const last = { status: 200, data: { items: ["b"] } };
const parent = { type: "customer", id: "1" };
function setup() {
  const engine = new Unravel({ container: {} as HTMLElement });
  const execute = vi.fn<Connector["execute"]>().mockResolvedValue(last);
  engine.registerConnector("mock", { execute });
  engine.graph.upsertEntity({ key: parent, record: {} });
  return { engine, execute };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([
  [401, "authentication"],
  [403, "forbidden"],
  [429, "rateLimit"],
  [500, "server"],
] as const)(
  "keeps the cursor for explicit retry after HTTP %i",
  async (status, category) => {
    const { engine, execute } = setup();
    execute
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce({ status, data: "private body" });
    const batch = engine.createResultBatch("mock", request);
    await batch.loadMore();
    await expect(batch.loadMore()).rejects.toMatchObject({
      category,
      status,
      message: expect.not.stringContaining("private"),
    });
    expect(execute).toHaveBeenCalledTimes(2);
    expect(await batch.loadMore()).toMatchObject({
      rows: ["b"],
      loaded: 2,
      hasMore: false,
    });
    expect(execute.mock.calls[2]![0]).toEqual(execute.mock.calls[1]![0]);
    engine.dispose();
  },
);

it("times out an uncooperative connector and lets independent work succeed", async () => {
  vi.useFakeTimers();
  const { engine, execute } = setup();
  execute.mockImplementationOnce(() => new Promise(() => {}));
  const slow = engine.createResultBatch("mock", request, { timeoutMs: 100 });
  const failed = expect(slow.loadMore()).rejects.toMatchObject({
    category: "timeout",
  });
  expect(slow.pending).toBe(true);
  expect(
    (await engine.createResultBatch("mock", request).loadMore()).rows,
  ).toEqual(["b"]);
  await vi.advanceTimersByTimeAsync(100);
  await failed;
  expect(slow.pending).toBe(false);
  expect(execute.mock.calls[0]![1].aborted).toBe(true);
  expect((await slow.loadMore()).rows).toEqual(["b"]);
  expect(vi.getTimerCount()).toBe(0);
  engine.dispose();
});

it("rejects malformed rows before consuming a cursor", async () => {
  const { engine, execute } = setup();
  execute.mockResolvedValueOnce(first).mockResolvedValueOnce({
    status: 200,
    data: { items: [false], cursor: "other" },
  });
  const batch = engine.createResultBatch("mock", request, {
    validateRows: (rows) => rows.every((item) => typeof item === "string"),
  });
  await batch.loadMore();
  await expect(batch.loadMore()).rejects.toMatchObject({
    category: "malformed",
  });
  expect(await batch.loadMore()).toMatchObject({ loaded: 2, rows: ["b"] });
  expect(execute.mock.calls[2]![0].parameters).toEqual({ after: "next" });
  engine.dispose();
});

it.each(["remove and restore", "refresh", "replace workspace", "cancel"])(
  "discards stale responses after %s",
  async (action) => {
    const { engine, execute } = setup();
    let resolve!: (value: typeof last) => void;
    execute.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const batch = engine.createResultBatch("mock", request, { parent });
    const commit = vi.fn();
    const pending = batch.loadMore().then(commit);
    engine.graph.upsertEntity({ key: { type: "other", id: "1" }, record: {} });
    expect(execute.mock.calls[0]![1].aborted).toBe(false);
    if (action === "remove and restore") {
      engine.graph.removeEntity(parent);
      engine.undo();
    }
    if (action === "refresh")
      engine.graph.upsertEntity({ key: parent, record: { updated: true } });
    if (action === "replace workspace") engine.dispose();
    if (action === "cancel") batch.cancel();
    resolve(last);
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(commit).not.toHaveBeenCalled();
    expect(execute.mock.calls[0]![1].aborted).toBe(true);
    if (action === "cancel")
      expect((await batch.loadMore()).rows).toEqual(["b"]);
    else
      await expect(batch.loadMore()).rejects.toMatchObject({
        name: "AbortError",
      });
    engine.dispose();
  },
);

it("offers scoped reauthentication on 401 and uses the updated credential only on retry", async () => {
  const { engine } = setup();
  const api = {
    baseUrl: "https://bank.example.test",
    authentication: { type: "bearer", credential: "session" },
  };
  const provider = vi
    .fn()
    .mockReturnValueOnce("old-example")
    .mockReturnValueOnce("updated-example");
  const prompt = vi.fn();
  engine.registerConnector(
    "rest",
    createRestConnector({ bank: api }, provider, prompt),
  );
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json(last.data));
  vi.stubGlobal("fetch", fetch);
  const batch = engine.createResultBatch("rest", request);
  await expect(batch.loadMore()).rejects.toMatchObject({
    category: "authentication",
  });
  expect(prompt).toHaveBeenCalledWith({
    api: "bank",
    origin: api.baseUrl,
    type: "bearer",
    credential: "session",
    header: "Authorization",
  });
  expect(fetch).toHaveBeenCalledOnce();
  await batch.loadMore();
  expect(fetch.mock.calls[1]![1].headers.get("Authorization")).toBe(
    "Bearer updated-example",
  );
  engine.dispose();
});
