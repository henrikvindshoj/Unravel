import { afterEach, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "./network";
import {
  buildRestRequest,
  createRestConnector,
  ConnectorRegistry,
  type ConnectorRequest,
} from "../packages/engine/src/index";
import github from "../configurations/github.json";

const bank = {
  baseUrl: "https://bank.example.test/v1/",
  authentication: { type: "none" },
};
const apis = {
  bank,
  records: { ...bank, baseUrl: "https://records.example.test:8443/data" },
};
const search = { api: "bank", endpoint: "/find?q={{ query }}" };
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("encodes path segments and query variables once without changing the configured base", () => {
  const special = "a/b ?#&=%2F+!'()*ø";
  const { url, init } = buildRestRequest(apis, {
    ...search,
    endpoint: "/people/{{owner.id}}?q={{query}}&active={{active}}",
    variables: { owner: { id: special }, query: special, active: false },
  });
  expect(url.pathname).toBe(
    "/v1/people/a%2Fb%20%3F%23%26%3D%252F%2B%21%27%28%29%2A%C3%B8",
  );
  expect([...url.searchParams]).toEqual([
    ["q", special],
    ["active", "false"],
  ]);
  expect(init).toMatchObject({
    method: "GET",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    mode: "cors",
    referrerPolicy: "no-referrer",
  });
  expect(init.body).toBeUndefined();
});

it("uses the supplied GitHub action without changing its nested owner fields", () => {
  const action = github.entities.repo.actions.issues;
  const { url } = buildRestRequest(github.apis, {
    ...action,
    variables: { owner: { login: "example-lab" }, name: "atlas" },
    parameters: { page: "2" },
  });
  expect(url.href).toBe(
    "https://api.github.com/repos/example-lab/atlas/issues?page=2",
  );
});

it("routes GET and retrieval POST separately and keeps typed JSON values literal", async () => {
  const registry = new ConnectorRegistry();
  const scope = structuredClone(apis);
  registry.register("rest", createRestConnector(scope));
  scope.bank.baseUrl = "https://wrong.example.test";
  server.use(
    http.get("https://bank.example.test/v1/find", ({ request }) =>
      HttpResponse.json({ q: new URL(request.url).searchParams.get("q") }),
    ),
    http.post(
      "https://records.example.test:8443/data/filter",
      async ({ request }) =>
        HttpResponse.json({
          type: request.headers.get("content-type"),
          filter: await request.json(),
        }),
    ),
  );
  const query = 'a&b="x" {{missing}}';
  const first = await registry.execute("rest", {
    ...search,
    variables: { query },
  });
  expect(first).toMatchObject({ status: 200, data: { q: query } });
  const values = [0, false, null, { code: "{{missing}}" }];
  const body = {
    term: "{{query}}",
    nested: [
      "{{values}}",
      "exact: {{query}}",
      "{{values.0}}",
      "{{values.1}}",
      "{{values.2}}",
    ],
  };
  const second = await registry.execute("rest", {
    api: "records",
    method: "POST",
    endpoint: "/filter",
    body,
    variables: { query, values },
  });
  expect(second.data).toEqual({
    type: "application/json",
    filter: {
      term: query,
      nested: [values, "exact: " + query, 0, false, null],
    },
  });
  expect(body.term).toBe("{{query}}");
  registry.dispose();
});

it.each([
  "https://other.example.test/a",
  "//other.example.test/a",
  "/\\other.example.test",
  "/a/../b",
  "/%2e%2E/b",
  "/a%2f..%2fb",
  "/%252e%252e/b",
  "/a#fragment",
  "/a\n/b",
  "/a/{{missing}}",
])(
  "blocks unsafe or unresolved endpoint %s before dispatch",
  async (endpoint) => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(
      createRestConnector(apis).execute(
        { ...search, endpoint },
        new AbortController().signal,
      ),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  },
);

it.each([".", "..", "../escape", "a/../b", "%2e%2e%2fescape", "..\\escape"])(
  "rejects traversal via a substituted path %s",
  (id) => {
    expect(() =>
      buildRestRequest(apis, {
        api: "bank",
        endpoint: "/item/{{id}}",
        variables: { id },
      }),
    ).toThrow(/scope/);
  },
);

it.each([
  "http://bank.example.test",
  "https://user@bank.example.test",
  "https://bank.example.test/a/../b",
  "https://bank.example.test/%2e%2e",
  "https://bank.example.test?token=x",
  "https://bank.example.test\\@other.example.test",
])("rejects invalid bases %s", (baseUrl) => {
  expect(() =>
    buildRestRequest(
      { bank: { ...bank, baseUrl } },
      { ...search, variables: { query: "a" } },
    ),
  ).toThrow();
});

it("rejects unknown APIs, private or mock destinations and unsupported methods before fetch", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const rest = createRestConnector({
    ...apis,
    private: { ...bank, authentication: { type: "bearer" } },
    demo: { ...bank, connector: "mock" },
  });
  const base = { api: "bank", endpoint: "/records" };
  for (const request of [
    { ...base, api: "constructor" },
    { ...base, api: "private" },
    { ...base, api: "demo" },
    { ...base, body: {} },
    { ...base, method: "DELETE" },
  ]) {
    await expect(
      rest.execute(request as ConnectorRequest, new AbortController().signal),
    ).rejects.toThrow();
  }
  expect(fetch).not.toHaveBeenCalled();
});

it("never executes getters or serializes unsafe variables", () => {
  const read = vi.fn();
  const variables = Object.defineProperty({}, "query", {
    enumerable: true,
    get: read,
  });
  expect(() => buildRestRequest(apis, { ...search, variables })).toThrow();
  for (const payload of [
    variables,
    JSON.parse('{"__proto__":{}}'),
    Infinity,
    "x".repeat(1024 * 1024),
  ]) {
    expect(() =>
      buildRestRequest(apis, {
        api: "bank",
        endpoint: "/find",
        method: "POST",
        body: { filter: "{{payload}}" },
        variables: { payload },
      }),
    ).toThrow();
  }
  expect(read).not.toHaveBeenCalled();
});

it("refuses cross-origin redirects without contacting the second API", async () => {
  const foreign = vi.fn(() => HttpResponse.json([]));
  server.use(
    http.get("https://bank.example.test/v1/find", () =>
      HttpResponse.redirect(
        "https://records.example.test:8443/data/other",
        302,
      ),
    ),
    http.get("https://records.example.test:8443/data/other", foreign),
  );
  const fetch = vi.spyOn(globalThis, "fetch");
  await expect(
    createRestConnector(apis).execute(
      { ...search, variables: { query: "a" } },
      new AbortController().signal,
    ),
  ).rejects.toThrow();
  expect(fetch).toHaveBeenCalledWith(
    expect.any(URL),
    expect.objectContaining({ redirect: "error", credentials: "omit" }),
  );
  expect(foreign).not.toHaveBeenCalled();
});

it("blocks aborted requests and returns safe errors for invalid responses", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response('{"constructor":{}}'))
    .mockResolvedValueOnce(new Response("private", { status: 403 }));
  vi.stubGlobal("fetch", fetch);
  const rest = createRestConnector(apis);
  const request = { ...search, variables: { query: "demo" } };
  await expect(
    rest.execute(request, AbortSignal.abort()),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(fetch).not.toHaveBeenCalled();
  await expect(
    rest.execute(request, new AbortController().signal),
  ).rejects.toMatchObject({ category: "malformed" });
  await expect(
    rest.execute(request, new AbortController().signal),
  ).resolves.toMatchObject({ status: 403, data: null });
});

it("does not interpret an absolute URL inside a variable as a destination", () => {
  const target = "https://other.example.test/a?x=1#b";
  const { url } = buildRestRequest(apis, {
    api: "bank",
    endpoint: "/items/{{id}}",
    variables: { id: target },
  });
  expect(url.origin).toBe("https://bank.example.test");
  expect(url.pathname).toBe("/v1/items/" + encodeURIComponent(target));
  expect(url.search).toBe("");
});

it("limits decoded response bytes even without a content length", async () => {
  const stream = new ReadableStream({
    start(controller) {
      const chunk = new Uint8Array(1024 * 1024);
      for (let i = 0; i < 17; i++) controller.enqueue(chunk);
      controller.close();
    },
  });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(stream)));
  await expect(
    createRestConnector(apis).execute(
      { api: "bank", endpoint: "/items" },
      new AbortController().signal,
    ),
  ).rejects.toThrow("16 MiB");
});
