import { expect, it } from "vitest";
import { validateConfiguration } from "../packages/engine/src/index";
import access from "../configurations/banking-access.json";
import bank from "../configurations/banking.json";
import github from "../configurations/github.json";
import demo from "../apps/web/src/demo/preview.json";

it.each([bank, github, demo, access])(
  "validates $name locally without changing it",
  (sample) => {
    const original = structuredClone(sample);
    expect(
      validateConfiguration(sample, {
        connectors: sample === demo ? ["mock"] : [],
      }),
    ).toEqual([]);
    expect(sample).toEqual(original);
  },
);

it("reports every missing identity at the exact field and array index", () => {
  const data = structuredClone(bank);
  Reflect.deleteProperty(data.entities.customer, "id");
  Reflect.deleteProperty(
    data.entities.customer.actions.payments.map.links[0]!,
    "id",
  );
  const errors = validateConfiguration(data);
  expect(errors.map((e) => e.path).sort()).toEqual([
    "$.entities.customer.actions.payments.map.links[0].id",
    "$.entities.customer.id",
  ]);
  expect(errors.every((e) => e.message.includes("Required"))).toBe(true);
});

it("keeps root, unknown fields and version errors distinct without echoing values", () => {
  expect(validateConfiguration(null)).toEqual([
    { path: "$", message: "must be object" },
  ]);
  const errors = validateConfiguration({
    ...bank,
    version: "2.0",
    token: "private",
    search: [{ ...bank.search[0], "a.b": "private" }],
  });
  expect(errors).toHaveLength(3);
  expect(errors).toContainEqual({
    path: "$.version",
    message: 'Expected "1.0".',
  });
  expect(errors).toContainEqual({ path: "$.token", message: "Unknown field." });
  expect(errors).toContainEqual({
    path: '$.search[0]["a.b"]',
    message: "Unknown field.",
  });
  expect(validateConfiguration(bank)).toEqual([]);
  expect(errors).toHaveLength(3);
});

it("unescapes JSON pointers and quotes invalid dictionary names", () => {
  const data = {
    ...bank,
    entities: { "client/~1": { ...bank.entities.customer, id: "" } },
  };
  expect(
    validateConfiguration(data)
      .map((e) => e.path)
      .sort(),
  ).toEqual(['$.entities["client/~1"]', '$.entities["client/~1"].id']);
});

it("only reports fields for the selected authentication and paging variants", () => {
  const data = {
    ...bank,
    apis: {
      bank: {
        ...bank.apis.bank,
        authentication: { type: "apiKey", credential: "key" },
      },
    },
    search: [
      {
        ...bank.search[0],
        pagination: { type: "cursor", parameter: "cursor" },
      },
    ],
  };
  expect(validateConfiguration(data).map((e) => e.path)).toEqual([
    "$.apis.bank.authentication.header",
    "$.search[0].pagination.cursorPath",
  ]);
  data.search[0]!.pagination.type = "bad";
  expect(validateConfiguration(data)).toContainEqual({
    path: "$.search[0].pagination.type",
    message: "Expected one of local, page, offset, cursor, next.",
  });
});

it("only uses the local contract, ignoring inherited fields and schema URLs", () => {
  const data = Object.assign(Object.create({ version: "1.0" }), bank, {
    $schema: "https://example.invalid/anything",
  });
  delete data.version;
  expect(validateConfiguration(data).map((e) => e.path)).toEqual(["$.version"]);
});

it("validates optional card and connection spacing", () => {
  const withLayout = (spacing: number, connectionSpacing: number) =>
    validateConfiguration({
      ...github,
      layout: { spacing, connectionSpacing },
    });
  expect(withLayout(88, 14)).toEqual([]);
  expect(withLayout(-1, 14)).not.toEqual([]);
  expect(withLayout(88, 101)).not.toEqual([]);
});
