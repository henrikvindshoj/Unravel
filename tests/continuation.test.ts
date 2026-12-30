import { afterEach, expect, it, vi } from "vitest";
import {
  ConnectorRegistry,
  createResultBatch,
  createRestConnector,
  validateConfiguration,
} from "../packages/engine/src/index";
import bank from "../configurations/banking.json";

const baseUrl = "https://bank.example.test:8443/v1";
const apis = {
  bank: { baseUrl, authentication: { type: "bearer", credential: "session" } },
};
const input = {
  api: "bank",
  endpoint: "/records?sort=id",
  resultsPath: "items",
  totalPath: "meta.count",
};
const cursor = {
  type: "cursor",
  cursorPath: "meta.after",
  parameter: "cursor",
} as const;
const next = { type: "next", nextPath: "meta.after" } as const;
const result = (after?: unknown, items = [1]) =>
  Response.json({ items, meta: { after, count: 4 } });
function setup() {
  const registry = new ConnectorRegistry();
  const provider = vi.fn(() => "synthetic-token");
  registry.register("rest", createRestConnector(apis, provider));
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal("fetch", fetch);
  return { registry, provider, fetch };
}
afterEach(() => vi.unstubAllGlobals());

it("preserves opaque cursors through query encoding, short pages and empty intermediate pages", async () => {
  const { registry, fetch } = setup();
  const token = " +/= &?%2F#雪 {{query}} ";
  fetch
    .mockResolvedValueOnce(result(token))
    .mockResolvedValueOnce(result("0", []))
    .mockResolvedValueOnce(result(null, [2, 3, 4]));
  const batch = createResultBatch(registry, "rest", {
    ...input,
    pagination: { ...cursor, limit: "take" },
  });
  expect(await batch.loadMore()).toMatchObject({
    loaded: 1,
    total: 4,
    hasMore: true,
  });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(await batch.loadMore()).toMatchObject({ loaded: 1, hasMore: true });
  expect(await batch.loadMore()).toMatchObject({ loaded: 4, hasMore: false });
  expect(
    fetch.mock.calls.map(([url]) => [...new URL(String(url)).searchParams]),
  ).toEqual(
    [null, token, "0"].map((value) => [
      ["sort", "id"],
      ["take", "20"],
      ...(value === null ? [] : [["cursor", value]]),
    ]),
  );
  await expect(batch.loadMore()).rejects.toThrow("exhausted");
});

for (const pagination of [cursor, next]) {
  it.each([undefined, null, ""])(
    pagination.type + " ends on a missing, null or empty continuation (%s)",
    async (after) => {
      const { registry, fetch } = setup();
      fetch.mockResolvedValueOnce(result(after, [1, 2, 3, 4]));
      const batch = createResultBatch(registry, "rest", {
        ...input,
        pagination: { ...pagination, size: 4 },
      });
      expect(await batch.loadMore()).toMatchObject({
        hasMore: false,
        loaded: 4,
      });
      await expect(batch.loadMore()).rejects.toThrow("exhausted");
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  it(
    pagination.type +
      " rejects cycles and retries the same position after failure",
    async () => {
      const { registry, fetch } = setup();
      fetch
        .mockResolvedValueOnce(result("?a=1"))
        .mockResolvedValueOnce(result("?a=2"))
        .mockResolvedValueOnce(result("?a=1"))
        .mockResolvedValueOnce(result(false))
        .mockResolvedValueOnce(result(null));
      const batch = createResultBatch(registry, "rest", {
        ...input,
        pagination,
      });
      await batch.loadMore();
      await batch.loadMore();
      await expect(batch.loadMore()).rejects.toThrow("Repeated");
      await expect(batch.loadMore()).rejects.toThrow("Invalid pagination");
      expect(await batch.loadMore()).toMatchObject({
        loaded: 3,
        hasMore: false,
      });
      expect(
        new Set(fetch.mock.calls.slice(2).map(([url]) => String(url))).size,
      ).toBe(1);
    },
  );

  it(
    pagination.type +
      " never forwards a pending continuation to a replacement origin",
    async () => {
      const { registry, fetch } = setup();
      fetch.mockResolvedValueOnce(result("?a=1"));
      const batch = createResultBatch(registry, "rest", {
        ...input,
        pagination,
      });
      await batch.loadMore();
      const provider = vi.fn(() => "other");
      registry.register(
        "rest",
        createRestConnector(
          { bank: { ...apis.bank, baseUrl: "https://other.example.test" } },
          provider,
        ),
        { replace: true },
      );
      await expect(batch.loadMore()).rejects.toThrow("destination changed");
      expect(provider).not.toHaveBeenCalled();
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );
}

it("resolves absolute and relative next URLs against the last page without replaying POST or re-encoding", async () => {
  const { registry, fetch, provider } = setup();
  const second = baseUrl + "/pages/two?token=a%2Bb%252F%3D&x=1&x=2";
  fetch
    .mockResolvedValueOnce(result(second))
    .mockResolvedValueOnce(result("three?b=1"))
    .mockResolvedValueOnce(result("?b=2"))
    .mockResolvedValueOnce(result());
  const batch = createResultBatch(registry, "rest", {
    ...input,
    pagination: next,
    method: "POST",
    body: { filter: "value" },
  });
  for (let i = 1; i <= 4; i++)
    expect(await batch.loadMore()).toMatchObject({ loaded: i, hasMore: i < 4 });
  expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
    baseUrl + input.endpoint,
    second,
    baseUrl + "/pages/three?b=1",
    baseUrl + "/pages/three?b=2",
  ]);
  for (const [, init] of fetch.mock.calls.slice(1)) {
    expect(init?.method).toBe("GET");
    expect(init?.body).toBeUndefined();
    expect(init?.redirect).toBe("error");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer synthetic-token",
    );
  }
  expect(provider).toHaveBeenCalledTimes(4);
});

it.each([
  "https://other.example.test/v1/page",
  "https://bank.example.test/v1/page",
  "http://bank.example.test:8443/v1/page",
  "//bank.example.test:8443/v1/page",
  "/v10/page",
  "/v1/../v1/page",
  "/v1/%252e%252e/escape",
  "/v1/records#private",
  "https://user@bank.example.test:8443/v1/page",
  "/v1/\\host",
  "javascript:alert(1)",
  "/v1/records?sort=%69d",
])(
  "rejects unsafe links or a return to the initial page before a second credential lookup: %s",
  async (link) => {
    const { registry, fetch, provider } = setup();
    fetch.mockResolvedValueOnce(result(link));
    const batch = createResultBatch(registry, "rest", {
      ...input,
      pagination: next,
    });
    await expect(batch.loadMore()).rejects.toThrow(/scope|Repeated/);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(provider).toHaveBeenCalledTimes(1);
  },
);

it("validates optional cursor limits and requires a trusted base for next links", () => {
  const config = {
    ...bank,
    search: [{ ...bank.search[0], pagination: cursor }],
  };
  expect(validateConfiguration(config)).toEqual([]);
  expect(
    validateConfiguration({
      ...config,
      search: [
        { ...bank.search[0], pagination: { ...cursor, limit: "cursor" } },
      ],
    }),
  ).toMatchObject([{ path: "$.search[0].pagination.limit" }]);
  const registry = new ConnectorRegistry();
  registry.register("custom", { execute: vi.fn() });
  expect(() =>
    createResultBatch(registry, "custom", { ...input, pagination: next }),
  ).toThrow("base URL");
});

it("detects the initial cursor in a resumed request without requiring a limit parameter", async () => {
  const { registry, fetch } = setup();
  fetch.mockResolvedValueOnce(result("opaque/+"));
  const batch = createResultBatch(registry, "rest", {
    ...input,
    pagination: cursor,
    parameters: { cursor: "opaque/+" },
  });
  await expect(batch.loadMore()).rejects.toThrow("Repeated cursor");
  expect(String(fetch.mock.calls[0]![0])).toBe(
    baseUrl + "/records?sort=id&cursor=opaque%2F%2B",
  );
});

for (const pagination of [cursor, next]) {
  it(
    pagination.type + " restores the request and its visited tokens after undo",
    async () => {
      const { registry, fetch } = setup();
      const batch = createResultBatch(registry, "rest", {
        ...input,
        pagination,
      });
      fetch
        .mockResolvedValueOnce(result("?page=2"))
        .mockResolvedValueOnce(result("?page=3", [2]))
        .mockResolvedValueOnce(result("?page=3", [2]))
        .mockResolvedValueOnce(result("?page=2", [3]));
      await batch.loadMore();
      const undo = batch.checkpoint();
      const second = await batch.loadMore();
      undo();
      expect(await batch.loadMore()).toEqual(second);
      expect(String(fetch.mock.calls[2]![0])).toBe(
        String(fetch.mock.calls[1]![0]),
      );
      await expect(batch.loadMore()).rejects.toThrow(/Repeated/);
    },
  );
}
