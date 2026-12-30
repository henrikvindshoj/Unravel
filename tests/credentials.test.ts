import { afterEach, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "./network";
import {
  SessionCredentials,
  getCredentialScope,
  createRestConnector,
  buildRestRequest,
  validateConfiguration,
  ConnectorRegistry,
} from "../packages/engine/src/index";
import bank from "../configurations/banking.json";

const bearer = { type: "bearer", credential: "shared" };
const apiKey = { type: "apiKey", credential: "shared", header: "X-Bank-Key" };
const baseUrl = "https://bank.example.test:8443";
const apis = {
  bank: { baseUrl, authentication: bearer },
  second: { baseUrl, authentication: bearer },
  partner: { baseUrl: "https://partner.example.test", authentication: apiKey },
  public: {
    baseUrl: "https://public.example.test",
    authentication: { type: "none" },
  },
};
const request = { api: "bank", endpoint: "/records" };
const signal = new AbortController().signal;
const token = "synthetic-token-812";
const key = "synthetic-key-093";
afterEach(() => vi.unstubAllGlobals());

it("scopes credentials to API, origin, header, mode and lookup name without serializing values", async () => {
  const store = new SessionCredentials();
  const scope = getCredentialScope(apis, "bank")!;
  store.set(scope, token);
  expect(store.has(getCredentialScope(apis, "second")!)).toBe(false);
  for (const difference of [
    { origin: "https://bank.example.test" },
    { credential: "new" },
    { header: "X-Key" },
    { type: "apiKey" as const },
  ])
    expect(store.has({ ...scope, ...difference })).toBe(false);
  const registry = new ConnectorRegistry();
  registry.register("rest", createRestConnector(apis, store.provide));
  server.use(
    http.get(baseUrl + "/records", () => HttpResponse.json([{ id: "1" }])),
  );
  const result = await registry.execute("rest", request);
  expect(
    JSON.stringify({
      store,
      registry,
      apis,
      request,
      built: buildRestRequest(apis, request),
      result,
    }),
  ).not.toContain(token);
  store.remove(scope);
  expect(store.has(scope)).toBe(false);
  store.set(scope, token);
  store.clear();
  await expect(registry.execute("rest", request)).rejects.toThrow(
    "credential required",
  );
  registry.dispose();
});

it("attaches credentials only to each confirmed origin and leaves public requests anonymous", async () => {
  const store = new SessionCredentials();
  store.set(getCredentialScope(apis, "bank")!, token);
  store.set(getCredentialScope(apis, "partner")!, key);
  const provide = vi.fn(store.provide);
  const rest = createRestConnector(apis, provide);
  const seen: Request[] = [];
  for (const api of ["bank", "partner", "public"] as const) {
    server.use(
      http.get(apis[api].baseUrl + "/records", ({ request }) => {
        seen.push(request);
        return HttpResponse.json([]);
      }),
    );
    await rest.execute({ ...request, api }, signal);
  }
  await expect(
    rest.execute({ ...request, api: "second" }, signal),
  ).rejects.toThrow("credential required");
  const moved = createRestConnector(
    { bank: { ...apis.bank, baseUrl: apis.partner.baseUrl } },
    store.provide,
  );
  await expect(moved.execute(request, signal)).rejects.toThrow(
    "credential required",
  );
  expect(
    seen.map((r) => [
      r.headers.get("authorization"),
      r.headers.get("x-bank-key"),
    ]),
  ).toEqual([
    ["Bearer " + token, null],
    [null, key],
    [null, null],
  ]);
  expect(provide).toHaveBeenCalledTimes(3);
  expect(provide).toHaveBeenCalledWith(
    {
      api: "bank",
      origin: baseUrl,
      header: "Authorization",
      type: "bearer",
      credential: "shared",
    },
    signal,
  );
});

it("does not consult the provider for invalid requests and does not send after cancellation", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const controller = new AbortController();
  const provider = vi.fn(async () => {
    controller.abort();
    return token;
  });
  const rest = createRestConnector(apis, provider);
  await expect(
    rest.execute({ ...request, endpoint: "//other.example.test" }, signal),
  ).rejects.toThrow();
  expect(provider).not.toHaveBeenCalled();
  await expect(rest.execute(request, controller.signal)).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(fetch).not.toHaveBeenCalled();
});

it.each([
  "Authorization",
  "Cookie",
  "Content-Type",
  "Host",
  "sec-test",
  "Proxy-X",
  "X-Key\nBad",
  "X-HTTP-Method-Override",
])(
  "rejects unsafe key header %s at validation and dispatch",
  async (header) => {
    const apis = { bank: { baseUrl, authentication: { ...apiKey, header } } };
    expect(validateConfiguration({ ...bank, apis })).toMatchObject([
      { path: "$.apis.bank.authentication.header" },
    ]);
    const provider = vi.fn(() => key);
    await expect(
      createRestConnector(apis, provider).execute(request, signal),
    ).rejects.toThrow();
    expect(provider).not.toHaveBeenCalled();
  },
);

it("sanitizes provider, header, transport and response failures", async () => {
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new Error(token))
    .mockResolvedValueOnce(Response.json({ echo: token }))
    .mockResolvedValueOnce(Response.json([], { headers: { "X-Echo": token } }))
    .mockResolvedValueOnce(new Response(token, { status: 401 }));
  vi.stubGlobal("fetch", fetch);
  const provider = vi
    .fn()
    .mockRejectedValueOnce(new Error(token))
    .mockResolvedValueOnce(token + "\n")
    .mockResolvedValue(token);
  const rest = createRestConnector(apis, provider);
  for (let i = 0; i < 5; i++) {
    await expect(rest.execute(request, signal)).rejects.toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(token) }),
    );
  }
  const failure = await rest.execute(request, signal);
  expect(failure.status).toBe(401);
  expect(JSON.stringify(failure)).not.toContain(token);
  expect(fetch).toHaveBeenCalledTimes(4);
});

it("does not forward a token on redirect", async () => {
  const target = vi.fn(() => HttpResponse.json([]));
  server.use(
    http.get(baseUrl + "/records", () =>
      HttpResponse.redirect(apis.public.baseUrl + "/records", 302),
    ),
    http.get(apis.public.baseUrl + "/records", target),
  );
  await expect(
    createRestConnector(apis, () => token).execute(request, signal),
  ).rejects.toThrow();
  expect(target).not.toHaveBeenCalled();
});
