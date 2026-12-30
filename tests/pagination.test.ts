import { expect, it, vi } from "vitest";
import {
  ConnectorRegistry,
  createResultBatch,
  validateConfiguration,
  buildRestRequest,
  type Connector,
} from "../packages/engine/src/index";
import bank from "../configurations/banking.json";

function setup(handler: Connector["execute"]) {
  const registry = new ConnectorRegistry();
  const execute = vi.fn(handler);
  registry.register("mock", { execute });
  return { registry, execute };
}
const request = {
  api: "bank",
  endpoint: "/items?fixed=1",
  resultsPath: "data.items",
  totalPath: "meta.count",
};
const page = { type: "page", parameter: "p", limit: "per_page" } as const;
const offset = { type: "offset", parameter: "skip", limit: "take" } as const;
function response(items: unknown[], count?: number) {
  return { status: 200, data: { data: { items }, meta: { count } } };
}

for (const pagination of [page, offset, { type: "local" } as const]) {
  it.each([0, 20, 21, 41])(
    pagination.type + " preserves order and totals for %i rows",
    async (count) => {
      const all = Array.from({ length: count }, (_, i) => ({ id: count - i }));
      const { registry, execute } = setup(async (req) => {
        const { searchParams } = buildRestRequest(bank.apis, req).url;
        expect(searchParams.get("fixed")).toBe("1");
        if (pagination.type === "local") {
          expect(req.parameters).toBeUndefined();
          return response(all, count);
        }
        expect(searchParams.get(pagination.limit)).toBe("20");
        const position = Number(searchParams.get(pagination.parameter));
        const first =
          pagination.type === "page" ? (position - 1) * 20 : position;
        return response(all.slice(first, first + 20), count);
      });
      const batch = createResultBatch(registry, "mock", {
        ...request,
        pagination,
      });
      expect(execute).not.toHaveBeenCalled();
      const seen: unknown[] = [];
      for (let i = 0; i < Math.max(1, Math.ceil(count / 20)); i++) {
        const part = await batch.loadMore();
        expect(part.rows).toEqual(all.slice(i * 20, i * 20 + 20));
        seen.push(...part.rows);
        expect(part).toMatchObject({
          loaded: seen.length,
          total: count,
          hasMore: seen.length < count,
        });
      }
      expect(seen).toEqual(all);
      await expect(batch.loadMore()).rejects.toThrow("exhausted");
      expect(execute).toHaveBeenCalledTimes(
        pagination.type === "local" ? 1 : Math.max(1, Math.ceil(count / 20)),
      );
    },
  );
}

it("slices unpaged data only within the active batch and fetches fresh data on restart", async () => {
  const { registry, execute } = setup(async () => ({
    status: 200,
    data: Array.from({ length: 21 }, (_, i) => i),
  }));
  const input = { api: "bank", endpoint: "/items" };
  const first = createResultBatch(registry, "mock", input);
  expect((await first.loadMore()).rows).toHaveLength(20);
  const second = createResultBatch(registry, "mock", {
    ...input,
    pagination: { type: "local", size: 3 },
  });
  expect((await second.loadMore()).rows).toEqual([0, 1, 2]);
  expect((await first.loadMore()).rows).toEqual([20]);
  expect((await second.loadMore()).rows).toEqual([3, 4, 5]);
  expect(execute).toHaveBeenCalledTimes(2);
});

it("uses zero-based pages, preserves extra parameters and stops on a short page without a total", async () => {
  const { registry, execute } = setup(async () => response([1, 2]));
  const input = {
    ...request,
    parameters: { sort: "date" },
    pagination: { ...page, start: 0, size: 2 },
  };
  const batch = createResultBatch(registry, "mock", input);
  input.parameters.sort = "id";
  expect(await batch.loadMore()).toMatchObject({
    hasMore: true,
    total: undefined,
  });
  execute.mockResolvedValueOnce(response([3]));
  expect(await batch.loadMore()).toMatchObject({ hasMore: false, loaded: 3 });
  expect(execute.mock.calls.map(([r]) => r.parameters)).toEqual([
    { sort: "date", p: "0", per_page: "2" },
    { sort: "date", p: "1", per_page: "2" },
  ]);
});

it("advances a nonzero offset by returned count, retaining the first total if later omitted", async () => {
  const { registry, execute } = setup(async () => response([4, 5], 7));
  const batch = createResultBatch(registry, "mock", {
    ...request,
    pagination: { ...offset, start: 4 },
  });
  expect(await batch.loadMore()).toMatchObject({ loaded: 2, hasMore: true });
  execute.mockResolvedValueOnce(response([6]));
  expect(await batch.loadMore()).toMatchObject({
    loaded: 3,
    total: 7,
    hasMore: false,
  });
  expect(execute.mock.calls.map(([r]) => r.parameters?.skip)).toEqual([
    "4",
    "6",
  ]);
});

it("does not skip a page after failure, overlap, invalid results, or cancellation", async () => {
  const { registry, execute } = setup(async () => response([1], 2));
  const batch = createResultBatch(registry, "mock", {
    ...request,
    pagination: { ...page, size: 1 },
  });
  const first = batch.loadMore();
  await expect(batch.loadMore()).rejects.toThrow("already loading");
  await first;
  execute
    .mockResolvedValueOnce({ status: 500, data: null })
    .mockResolvedValueOnce(response([2], -1))
    .mockResolvedValueOnce({ status: 200, data: {} });
  for (let i = 0; i < 3; i++) await expect(batch.loadMore()).rejects.toThrow();
  const controller = new AbortController();
  const pending = batch.loadMore(controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  execute.mockResolvedValueOnce(response([2], 2));
  expect(await batch.loadMore()).toMatchObject({
    rows: [2],
    loaded: 2,
    hasMore: false,
  });
  expect(execute.mock.calls.map(([r]) => r.parameters?.p)).toEqual([
    "1",
    "2",
    "2",
    "2",
    "2",
    "2",
  ]);
});

it("reports colliding parameter names before dispatch", () => {
  const pagination = { ...page, limit: "p" };
  expect(
    validateConfiguration({
      ...bank,
      search: [{ ...bank.search[0], pagination }],
    }),
  ).toMatchObject([{ path: "$.search[0].pagination.limit" }]);
  expect(() =>
    createResultBatch(new ConnectorRegistry(), "mock", {
      ...request,
      pagination,
    }),
  ).toThrow("distinct");
});

it("rejects oversized remote pages and retries the same position", async () => {
  const { registry, execute } = setup(async () => response([1, 2], 2));
  const batch = createResultBatch(registry, "mock", {
    ...request,
    pagination: { ...offset, size: 1 },
  });
  await expect(batch.loadMore()).rejects.toThrow("limit");
  execute.mockResolvedValueOnce(response([1], 2));
  expect(await batch.loadMore()).toMatchObject({ loaded: 1, hasMore: true });
  expect(execute.mock.calls.map(([r]) => r.parameters?.skip)).toEqual([
    "0",
    "0",
  ]);
});
