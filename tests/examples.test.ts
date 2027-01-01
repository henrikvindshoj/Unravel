// Executable companions to docs/EXAMPLES.md. This is the public engine entry
// point exposed as @unravel/engine to workspace applications.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "./network";
import {
  Unravel,
  SessionCredentials,
  createRestConnector,
  getCredentialScope,
  loadConfiguration,
  normalizeResults,
  type Configuration,
} from "../packages/engine/src/index";
import banking from "../configurations/banking.json";
import access from "../configurations/banking-access.json";
import github from "../configurations/github.json";
import repositories from "./fixtures/github/repositories.json";
import issues from "./fixtures/github/issues.json";

const file = (config: unknown) => new Blob([JSON.stringify(config)]);
const sender = { id: "U101", name: "Henrik Larsen", city: "Aarhus" };
const payment = {
  id: "P401",
  amount: "1250",
  date: "2026-11-24",
  receiver: { id: "U102", name: "Alice Holm", city: "Copenhagen" },
};

// Each example selects its only search result. An interactive host waits for
// the user to select a row before adding it.
async function selectOne(
  engine: Unravel,
  config: Configuration,
  query: string,
) {
  const search = config.search[0]!;
  const api = config.apis[search.api]!;
  const batch = engine.createResultBatch(api.connector ?? "rest", {
    ...search,
    variables: { query },
  });
  const page = await batch.loadMore();
  const { entities } = normalizeResults(config, search.map, page.rows);
  expect(entities).toHaveLength(1);
  const selected = entities[0]!;
  engine.graph.upsertEntity(selected);
  return selected.key;
}

it("banking.json loads two offset pages and follows a payment", async () => {
  const config = await loadConfiguration(file(banking));
  const base = config.apis.bank!.baseUrl;
  const payments = Array.from({ length: 21 }, (_, i) => ({
    ...payment,
    id: "P" + (401 + i),
  }));
  const offsets: number[] = [];
  server.use(
    http.get(base + "/customers", ({ request }) =>
      HttpResponse.json({
        items:
          new URL(request.url).searchParams.get("q") === "Henrik"
            ? [sender]
            : [],
      }),
    ),
    http.get(base + "/customers/U101/payments", ({ request }) => {
      const params = new URL(request.url).searchParams;
      const start = params.has("offset") ? Number(params.get("offset")) : -1;
      offsets.push(start);
      return HttpResponse.json({
        items: payments.slice(start, start + Number(params.get("limit"))),
      });
    }),
    http.get(base + "/payments/P401/receiver", () =>
      HttpResponse.json(payment.receiver),
    ),
  );
  const engine = new Unravel();
  try {
    engine.registerConnector("rest", createRestConnector(config.apis));
    const source = await selectOne(engine, config, "Henrik");
    const action = engine.expansion(config, source, "payments");
    expect(offsets).toEqual([]);
    await action.loadMore();
    expect(action.progress).toMatchObject({ loaded: 20, hasMore: true });
    expect(offsets).toEqual([0]);
    await action.loadMore();
    expect(action.progress).toMatchObject({ loaded: 21, hasMore: false });
    await engine
      .expansion(config, { type: "payment", id: "P401" }, "receiver")
      .loadMore();
    const graph = engine.graph.snapshot();
    expect(graph.entities).toHaveLength(23);
    expect(graph.relationships).toHaveLength(22);
    expect(graph.relationships.at(-1)).toMatchObject({
      from: { id: "P401" },
      to: { id: "U102" },
    });
    expect(offsets).toEqual([0, 20]);
  } finally {
    engine.dispose();
  }
});

it("github.json resolves row aliases through a host connector", async () => {
  const engine = new Unravel();
  try {
    engine.registerConnector("fixture", {
      async execute(request, signal) {
        signal.throwIfAborted();
        if (
          request.endpoint === "/search/repositories?q={{query}}" &&
          request.variables?.query === "atlas"
        )
          return { status: 200, data: repositories };
        if (
          request.endpoint === "/repos/{{owner.login}}/{{name}}/issues" &&
          request.variables?.name === "atlas" &&
          request.parameters?.page === "1" &&
          request.parameters.per_page === "20"
        )
          return { status: 200, data: issues };
        return { status: 404, data: null };
      },
    });
    const candidate = {
      ...github,
      apis: { github: { ...github.apis.github, connector: "fixture" } },
    };
    await expect(loadConfiguration(file(candidate))).rejects.toThrow();
    const config = await loadConfiguration(file(candidate), {
      connectors: engine.connectors.names,
    });
    const source = await selectOne(engine, config, "atlas");
    await engine.expansion(config, source, "issues").loadMore();
    const graph = engine.graph.snapshot();
    expect(graph.entities).toHaveLength(4);
    expect(graph.relationships).toHaveLength(4);
    for (const row of issues) {
      expect(graph.relationships).toContainEqual(
        expect.objectContaining({
          from: { type: "author", id: "101" },
          to: { type: "issue", id: String(row.id) },
        }),
      );
    }
  } finally {
    engine.dispose();
  }
});

it("banking-access.json keeps the two credentials separate and retries after sign-in", async () => {
  const config = await loadConfiguration(file(access));
  const engine = new Unravel();
  const session = new SessionCredentials();
  const bank = getCredentialScope(config.apis, "bank")!;
  const partner = getCredentialScope(config.apis, "partner")!;
  expect(bank.origin).toBe("https://bank.example.test:8443");
  expect(partner.origin).toBe("https://partner.example.test");
  let partnerCalls = 0;
  server.use(
    http.get(bank.origin + "/v1/customers", ({ request }) =>
      request.headers.get("Authorization") === "Bearer synthetic-bank" &&
      !request.headers.has("X-Partner-Key")
        ? HttpResponse.json({ items: [sender] })
        : new HttpResponse(null, { status: 401 }),
    ),
    http.get(partner.origin + "/customers/U101/payments", ({ request }) => {
      partnerCalls++;
      return request.headers.get("X-Partner-Key") === "synthetic-partner" &&
        !request.headers.has("Authorization")
        ? HttpResponse.json({ items: [payment] })
        : new HttpResponse(null, { status: 401 });
    }),
  );
  try {
    engine.registerConnector(
      "rest",
      createRestConnector(config.apis, session.provide),
    );
    // Synthetic stand-ins for values entered after confirming each destination.
    session.set(bank, "synthetic-bank");
    const source = await selectOne(engine, config, "Henrik");
    const transfers = engine.expansion(config, source, "transfers");
    await expect(transfers.loadMore()).rejects.toMatchObject({
      category: "authentication",
    });
    expect(partnerCalls).toBe(0);
    expect(engine.graph.snapshot().relationships).toHaveLength(0);
    session.set(partner, "synthetic-partner");
    await transfers.loadMore();
    expect(partnerCalls).toBe(1);
    expect(engine.graph.snapshot().relationships).toMatchObject([
      {
        key: { type: "transfer", id: "P401" },
        from: source,
        to: { type: "customer", id: "U102" },
      },
    ]);
  } finally {
    session.clear();
    engine.dispose();
  }
});

it("runs the payment, cursor and layout JSON printed in the configuration guide", async () => {
  const guide = readFileSync("docs/configuration/README.md", "utf8");
  const blocks = [...guide.matchAll(/^```json\n([\s\S]*?)^```/gm)].map(
    (match) => JSON.parse(match[1]!),
  );
  expect(blocks).toHaveLength(3);
  const [row, pagination, options] = blocks;
  expect(row).toEqual(payment);
  const search = { ...banking.search[0]!, pagination };
  const config = await loadConfiguration(
    file({ ...banking, ...options, search: [search] }),
  );
  expect(config.layout).toEqual({ spacing: 88, connectionSpacing: 14 });
  const params: string[] = [];
  server.use(
    http.get(config.apis.bank!.baseUrl + "/customers", ({ request }) => {
      const url = new URL(request.url);
      params.push(url.searchParams.toString());
      return HttpResponse.json(
        params.length === 1
          ? { items: [sender], meta: { after: "a+/=" } }
          : { items: [row.receiver] },
      );
    }),
  );
  const engine = new Unravel();
  try {
    engine.registerConnector("rest", createRestConnector(config.apis));
    const batch = engine.createResultBatch("rest", {
      ...config.search[0]!,
      variables: { query: "demo" },
    });
    expect((await batch.loadMore()).hasMore).toBe(true);
    expect(params).toEqual(["q=demo&take=20"]);
    expect(await batch.loadMore()).toMatchObject({ loaded: 2, hasMore: false });
    expect(params[1]).toBe("q=demo&take=20&after=a%2B%2F%3D");
  } finally {
    engine.dispose();
  }
});
