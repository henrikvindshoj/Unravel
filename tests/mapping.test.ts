import { expect, it, vi } from "vitest";
import {
  MappingError,
  normalizeResults,
  Unravel,
  type GraphEdit,
  type ResultMapping,
} from "../packages/engine/src/index";
import bank from "../configurations/banking.json";
import demo from "../apps/web/src/demo/preview.json";

const sender = { type: "customer", id: "001" };
const receiver = { id: "002", name: "Alex" };
const payment = { id: "P01", amount: 0, settled: false };
const row = { payment, receiver };
const actions = demo.entities.customer.actions;

it("maps the same payment through a card or directly, preserving its record and source", () => {
  const outgoing = normalizeResults(demo, actions.payments.map, [row], sender);
  const intermediate = { type: "payment", id: payment.id };
  const target = { type: "customer", id: receiver.id };
  expect(outgoing.entities).toEqual([{ key: intermediate, record: payment }]);
  const incoming = normalizeResults(
    demo,
    demo.entities.payment.actions.customer.map,
    [row],
    intermediate,
  );
  const direct = normalizeResults(demo, actions.transfers.map, [row], sender);
  expect(direct.entities).toEqual(incoming.entities);
  expect(direct.entities).toEqual([{ key: target, record: receiver }]);
  expect([
    ...outgoing.relationships,
    ...incoming.relationships,
    ...direct.relationships,
  ]).toEqual([
    {
      key: { type: "Sent", id: "P01" },
      from: sender,
      to: intermediate,
      record: payment,
    },
    {
      key: { type: "PaidTo", id: "P01" },
      from: intermediate,
      to: target,
      record: payment,
    },
    {
      key: { type: "Transfer", id: "P01" },
      from: sender,
      to: target,
      record: payment,
    },
  ]);
  expect(direct.relationships[0]!.record).not.toBe(payment);
});

const config = {
  entities: { person: { id: "identity.id" }, company: { id: "id" } },
  relationships: { owns: {} },
};
const mapping: ResultMapping = {
  entities: {
    owner: { type: "person", path: "parties.0" },
    business: { type: "company", path: "parties.1" },
  },
  links: [
    {
      type: "owns",
      from: "owner",
      to: "business",
      path: "contract",
      id: "number",
    },
  ],
};
function result(
  person: string | number,
  business: string,
  number: string | number,
) {
  return {
    parties: [
      { identity: { id: person }, name: "Same" },
      { id: business, name: "Same" },
    ],
    contract: { number },
  };
}
it("scopes aliases per row and deduplicates by type, ID and ordered endpoints", () => {
  const first = result("001", "001", 0);
  const updated = { ...first, contract: { number: "0", active: false } };
  const batch = normalizeResults(config, mapping, [
    first,
    first,
    result("001", "001", "02"),
    result(1, "001", 0),
    updated,
  ]);
  expect(batch.entities.map((e) => e.key)).toEqual([
    { type: "person", id: "001" },
    { type: "company", id: "001" },
    { type: "person", id: "1" },
  ]);
  expect(
    batch.relationships.map((l) => [l.key.id, l.from.id, l.to.id]),
  ).toEqual([
    ["0", "001", "001"],
    ["02", "001", "001"],
    ["0", "1", "001"],
  ]);
  expect(batch.relationships[0]!.record).toEqual(updated.contract);
});
it("keeps the original source outside the edits and commits repeated rows as one reversible change", () => {
  const engine = new Unravel({ container: {} as HTMLElement });
  const graph = engine.graph;
  const raw = { ...payment, receiver };
  const batch = normalizeResults(
    bank,
    bank.entities.customer.actions.transfers.map,
    [raw, raw],
    sender,
  );
  const edits: GraphEdit[] = [
    ...batch.entities.map((entity) => ({
      operation: "upsertEntity" as const,
      entity,
    })),
    ...batch.relationships.map((relationship) => ({
      operation: "upsertRelationship" as const,
      relationship,
    })),
  ];
  expect(() => graph.batch(edits)).toThrow(/endpoints/);
  expect(graph.snapshot().entities).toHaveLength(0);
  graph.upsertEntity({ key: sender, record: { name: "Original" } });
  graph.batch(edits);
  expect(graph.snapshot().relationships[0]!.record).toEqual(raw);
  expect(graph.snapshot().entities).toHaveLength(2);
  const same = graph.snapshot();
  engine.undo();
  expect(graph.snapshot()).toEqual({
    entities: [{ key: sender, record: { name: "Original" } }],
    relationships: [],
  });
  engine.redo();
  graph.batch(edits);
  expect(graph.snapshot()).toEqual(same);
  engine.dispose();
});

it("rejects incomplete results without borrowing an endpoint from a previous row", () => {
  const good = result(1, "2", 3);
  expect(() =>
    normalizeResults(config, mapping, [
      good,
      { ...good, parties: [good.parties[0]] },
    ]),
  ).toThrowError(
    expect.objectContaining({ row: 1, path: "map.entities.business.path" }),
  );
  expect(() =>
    normalizeResults(
      config,
      { ...mapping, links: [{ ...mapping.links![0]!, to: "absent" }] },
      [good],
    ),
  ).toThrow(/map.links\[0\].to/);
  expect(() => normalizeResults(demo, actions.transfers.map, [row])).toThrow(
    /map.links\[0\].from/,
  );
  expect(() =>
    normalizeResults(config, mapping, [{ ...good, contract: null }]),
  ).toThrow(/map.links\[0\].path/);
});
it.each([null, false, {}, [], 1.5, Number.MAX_SAFE_INTEGER + 1, "", " "])(
  "rejects invalid entity and link IDs %j",
  (value) => {
    expect(() =>
      normalizeResults(
        demo,
        actions.transfers.map,
        [{ payment, receiver: { id: value } }],
        sender,
      ),
    ).toThrow(/entities.customer.id/);
    expect(() =>
      normalizeResults(
        demo,
        actions.transfers.map,
        [{ payment: { id: value }, receiver }],
        sender,
      ),
    ).toThrow(/map.links\[0\].id/);
  },
);
it("rejects dangerous keys and getters without invoking them", () => {
  const get = vi.fn(() => "secret");
  const hostile = Object.defineProperty({ ...row }, "private", {
    enumerable: true,
    get,
  });
  for (const input of [
    hostile,
    { ...row, meta: JSON.parse('{"__proto__":{}}') },
    null,
    { ...row, large: "x".repeat(1024 * 1024) },
  ]) {
    expect(() =>
      normalizeResults(demo, actions.transfers.map, [input], sender),
    ).toThrow(MappingError);
  }
  expect(get).not.toHaveBeenCalled();
});

it("consolidates two local aliases for one entity and keeps link direction", () => {
  const both: ResultMapping = {
    entities: {
      left: { type: "customer", path: "a" },
      right: { type: "customer", path: "b" },
    },
    links: [
      { type: "Transfer", from: "left", to: "$source", id: "id" },
      { type: "Transfer", from: "$source", to: "right", id: "id" },
      { type: "Transfer", from: "left", to: "right", id: "id" },
    ],
  };
  const mapped = normalizeResults(
    demo,
    both,
    [{ id: "01", a: receiver, b: { ...receiver, name: "Updated" } }],
    sender,
  );
  expect(mapped.entities).toHaveLength(1);
  expect(mapped.entities[0]!.record.name).toBe("Updated");
  expect(mapped.relationships.map((l) => [l.from.id, l.to.id])).toEqual([
    ["002", "001"],
    ["001", "002"],
    ["002", "002"],
  ]);
});
