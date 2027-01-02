import { expect, it } from "vitest";
import { indexConnections, matches, matchText } from "./connectionFilter";
import type { Configuration } from "@unravel/engine";
import demo from "./demo/preview.json";

it("matches literal substrings and whole-value wildcard patterns without interpreting regex syntax", () => {
  expect(matchText("Alice Holm", "ice")).toBe(true);
  expect(matchText("Alice Holm", "A?i**e*")).toBe(true);
  expect(matchText("Alice Holm", "A?ice")).toBe(false);
  expect(matchText("A🌿B", "a?b")).toBe(true);
  expect(matchText("A.B [1]", "*.B [1]")).toBe(true);
  expect(matchText("aab", "a.b")).toBe(false);
  expect(matchText("U101", "U1??")).toBe(true);
  expect(matchText("U101", "U1???")).toBe(false);
  expect(matchText("U101", "U101*")).toBe(true);
});

it("indexes typed values and configured nested properties without coercing identifiers", () => {
  const { fields, records } = indexConnections(demo as Configuration, [
    {
      entities: [
        {
          key: { type: "account", id: "001" },
          record: {
            id: "001",
            ownership: { names: "Alex" },
            amount: 9.75,
            date: "2026-02-01T22:30:00-05:00",
            invalid: "2025-02-29",
            empty: null,
          },
        },
      ],
      relationships: [],
    },
  ]);
  expect(fields.get("id")?.kind).toBe("text");
  expect(fields.get("date")?.kind).toBe("date");
  expect(fields.get("amount")?.kind).toBe("number");
  expect(fields.get("invalid")?.kind).toBe("text");
  expect(fields.has("empty")).toBe(false);
  const row = records[0]!;
  expect(
    matches(
      row,
      { field: "ownership.names", query: "Al*", comparison: "eq" },
      "text",
    ),
  ).toBe(true);
  expect(
    matches(row, { field: "amount", query: "10", comparison: "lt" }, "number"),
  ).toBe(true);
  expect(
    matches(
      row,
      { field: "amount", query: "9.75", comparison: "ge" },
      "number",
    ),
  ).toBe(true);
  expect(
    matches(
      row,
      { field: "amount", query: "9.75", comparison: "gt" },
      "number",
    ),
  ).toBe(false);
  expect(
    matches(
      row,
      { field: "date", query: "2026-02-01", comparison: "eq" },
      "date",
    ),
  ).toBe(true);
  expect(
    matches(
      row,
      { field: "date", query: "2026-01-31", comparison: "gt" },
      "date",
    ),
  ).toBe(true);
  expect(
    matches(
      row,
      { field: "date", query: "2026-01-31", comparison: "le" },
      "date",
    ),
  ).toBe(false);
});
