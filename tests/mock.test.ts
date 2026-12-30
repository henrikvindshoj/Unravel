import { expect, it } from "vitest";
import {
  ConnectorRegistry,
  createResultBatch,
  normalizeResults,
} from "../packages/engine/src/index";
import {
  bankingPreview,
  cards,
  configuration,
} from "../apps/web/src/demo/preview";

const preview = bankingPreview();
function registry() {
  const registry = new ConnectorRegistry();
  registry.register("mock", preview.connector());
  return registry;
}

it("paginates configured searches and returns independent details for every record type", async () => {
  const api = registry();
  const search = (
    configuration as import("../packages/engine/src/index").Configuration
  ).search[0]!;
  const batch = createResultBatch(api, "mock", {
    ...search,
    variables: { query: "Customer" },
  });
  const first = await batch.loadMore();
  const second = await batch.loadMore();
  expect(first.rows).toHaveLength(20);
  expect(second.loaded).toBe(40);
  expect(
    normalizeResults(configuration, search.map, [...first.rows, ...second.rows])
      .entities,
  ).toHaveLength(40);
  for (const [type, config] of Object.entries(cards)) {
    const card = preview.results.find(
      (row) => row.card.key.type === type,
    )!.card;
    const request = config.details.request;
    const read = async () =>
      (
        await api.execute("mock", {
          ...request,
          variables: { id: card.key.id },
        })
      ).data;
    const data = await read();
    expect(
      normalizeResults(configuration, request.map, [data]).entities[0]?.key,
    ).toEqual(card.key);
    Object.assign(data as object, { id: "changed" });
    expect(await read()).toMatchObject({ id: card.key.id });
  }
});

it("resolves directed transfers without treating a company as a customer", async () => {
  const api = registry();
  const read = async (action: { api: string; endpoint: string }, id: string) =>
    (
      await createResultBatch(api, "mock", {
        ...action,
        variables: { id },
      }).loadMore()
    ).rows;
  const direct = cards.customer.actions.transfers;
  const transfers = normalizeResults(
    configuration,
    direct.map,
    await read(direct, "U101"),
    { type: "customer", id: "U101" },
  );
  expect(transfers.relationships).toContainEqual(
    expect.objectContaining({
      key: { type: "Transfer", id: "P401" },
      to: { type: "customer", id: "U102" },
    }),
  );
  expect(await read(cards.payment.actions.customer, "P405")).toEqual([]);
  expect(await read(cards.payment.actions.company, "P405")).toMatchObject([
    { receiver: { id: "C003" } },
  ]);
  expect(await read(cards.company.actions.address, "C003")).toMatchObject([
    { id: "L043" },
  ]);
});

it("rejects unknown routes, invalid cursors, writes and cancelled calls locally", async () => {
  const api = registry();
  const send = (endpoint: string) =>
    api.execute("mock", { api: "demo", endpoint });
  expect((await send("/records/missing")).status).toBe(404);
  expect((await send("/customers/U101/unknown")).status).toBe(404);
  expect((await send("/search/customer?after=missing")).status).toBe(400);
  expect((await send("/search/customer?limit=0")).status).toBe(400);
  const request = { api: "demo", endpoint: "/records" };
  expect(
    (await api.execute("mock", { ...request, method: "POST" })).status,
  ).toBe(405);
  await expect(
    api.execute("mock", request, AbortSignal.abort()),
  ).rejects.toMatchObject({ name: "AbortError" });
});
