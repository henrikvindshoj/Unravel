import { expect, it } from "vitest";
import { validateConfiguration } from "../packages/engine/src/index";
import bank from "../configurations/banking.json";
import github from "../configurations/github.json";

const customer = bank.entities.customer;
const payments = customer.actions.payments;

it("lists only the available names at each invalid mapping reference", () => {
  const data = structuredClone(github);
  const request = data.entities.repo.actions.issues;
  request.api = "toString";
  request.map.entities.author.type = "constructor";
  Object.assign(request.map.links[1]!, {
    type: "missing",
    from: "repo",
    to: "issue",
  });
  const root = "$.entities.repo.actions.issues";
  expect(validateConfiguration(data)).toEqual([
    { path: root + ".api", message: expect.stringContaining("github") },
    {
      path: root + ".map.entities.author.type",
      message: expect.stringContaining("repo, issue, author"),
    },
    {
      path: root + ".map.links[1].type",
      message: expect.stringContaining("contains, opened"),
    },
    ...["from", "to"].map((key) => ({
      path: root + ".map.links[1]." + key,
      message: expect.stringContaining("result, author, $source"),
    })),
  ]);
});

it("limits aliases to a single map and excludes $source when searching", () => {
  const data = {
    ...github,
    search: [
      ...github.search,
      {
        ...github.search[0],
        map: {
          entities: { "new-issue": { type: "issue" } },
          links: [
            { type: "contains", id: "id", from: "$source", to: "result" },
          ],
        },
      },
    ],
  };
  expect(validateConfiguration(data)).toEqual(
    ["from", "to"].map((key) => ({
      path: "$.search[1].map.links[0]." + key,
      message: "Unknown endpoint. Use new-issue.",
    })),
  );
});

it("checks unused connectors against built-in and per-call host names", () => {
  const data = {
    ...bank,
    apis: {
      ...bank.apis,
      "other-api": { ...bank.apis.bank, connector: "local" },
    },
  };
  expect(validateConfiguration(data, { connectors: ["local"] })).toEqual([]);
  expect(validateConfiguration(data, { connectors: ["mock"] })).toEqual([
    {
      path: '$.apis["other-api"].connector',
      message: "Unknown connector. Choose from rest, mock.",
    },
  ]);
  expect(validateConfiguration(data)).toHaveLength(1);
});

it("checks details and both refresh scopes without treating an edge as a source card", () => {
  const data = {
    ...bank,
    entities: {
      ...bank.entities,
      customer: {
        ...customer,
        details: { request: { ...payments, api: "missing" } },
        refresh: { ...customer.refresh, endpoint: "/customers/{{query}}" },
      },
    },
    relationships: {
      ...bank.relationships,
      sent: { ...bank.relationships.sent, refresh: payments },
    },
  };
  expect(validateConfiguration(data).map((e) => e.path)).toEqual([
    "$.entities.customer.details.request.api",
    "$.entities.customer.refresh.endpoint",
    "$.relationships.sent.refresh.map.links[0].from",
  ]);
});

it("validates nested JSON values with the scope of their request", () => {
  const data = {
    ...bank,
    search: [
      {
        ...bank.search[0],
        method: "POST",
        body: { terms: [true, null, 0, "{{ query }}", { "a.b": "{{id}}" }] },
      },
    ],
    entities: {
      ...bank.entities,
      customer: {
        ...customer,
        actions: {
          payments: {
            ...payments,
            method: "POST",
            body: {
              valid: "{{owner.login}}",
              invalid: "{{query}}",
              "{{id}}": true,
            },
          },
        },
      },
    },
  };
  expect(validateConfiguration(data).map((e) => e.path)).toEqual([
    '$.search[0].body.terms[4]["a.b"]',
    '$.entities.customer.actions.payments.body["{{id}}"]',
    "$.entities.customer.actions.payments.body.invalid",
  ]);
});

it.each([
  "{{}}",
  "{{owner..login}}",
  "{{customer()}}",
  "{{x.__proto__.y}}",
  "{{constructor}}",
  "{{prototype}}",
  "{{id",
  "id}}",
  "{{{name}}}",
  "{{query}}",
])("rejects invalid record templates %s", (title) => {
  const data = {
    ...bank,
    entities: { ...bank.entities, customer: { ...customer, title } },
  };
  expect(validateConfiguration(data).map((e) => e.path)).toEqual([
    "$.entities.customer.title",
  ]);
});

it("checks static origins, action labels, endpoint variables and display templates", () => {
  const data = {
    ...bank,
    apis: {
      bank: { ...bank.apis.bank, baseUrl: "https://{{id}}.example.com" },
    },
    search: [{ ...bank.search[0], endpoint: "/q/{{query}}/{{id}}" }],
    entities: {
      ...bank.entities,
      customer: {
        ...customer,
        subtitle: "{{query}}",
        actions: { payments: { ...payments, label: " " } },
      },
    },
    relationships: {
      ...bank.relationships,
      sent: { ...bank.relationships.sent, label: "{{amount + tax}}" },
    },
  };
  expect(validateConfiguration(data).map((e) => e.path)).toEqual([
    "$.apis.bank.baseUrl",
    "$.search[0].endpoint",
    "$.entities.customer.subtitle",
    "$.entities.customer.actions.payments.label",
    "$.relationships.sent.label",
  ]);
});

it("reports a GET body before the request can be dispatched", () => {
  const config = {
    ...bank,
    search: [{ ...bank.search[0], body: { q: "{{query}}" } }],
  };
  expect(validateConfiguration(config)).toEqual([
    { path: "$.search[0].body", message: expect.stringContaining("POST") },
  ]);
});
