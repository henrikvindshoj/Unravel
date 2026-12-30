import { expect, it, vi } from "vitest";
import {
  resolvePath,
  resolveFields,
  interpolateRecord,
  validateConfiguration,
} from "../packages/engine/src/index";
import bank from "../configurations/banking.json";

it("traverses own JSON values and preserves scalar types", () => {
  const row = { count: 0, ok: false, empty: "", none: null };
  const record = { items: [row] };
  expect(resolvePath(record, "items.0")).toBe(row);
  for (const [key, value] of Object.entries(row))
    expect(resolvePath(record, "items.0." + key)).toBe(value);
  for (const path of [
    "items.length",
    "items..0",
    "items.0.none.id",
    "items.0.empty.length",
    "items.1",
    "items[0]",
    "",
  ])
    expect(resolvePath(record, path)).toBeUndefined();
});

it("ignores inherited properties, getter functions and dangerous own keys at any depth", () => {
  const read = vi.fn(() => "secret");
  const child = Object.create({ inherited: "secret" });
  Object.defineProperty(child, "getter", { get: read, enumerable: true });
  for (const key of ["__proto__", "prototype", "constructor"]) {
    Object.defineProperty(child, key, { value: { id: 123 }, enumerable: true });
    expect(resolvePath({ child }, "child." + key + ".id")).toBeUndefined();
    expect(resolvePath(child, key)).toBeUndefined();
  }
  expect(
    interpolateRecord(
      { child },
      "{{child.inherited}}{{child.getter}}{{child.constructor.id}}",
    ),
  ).toBe("");
  expect(read).not.toHaveBeenCalled();
});

it("interpolates scalar text once without interpreting markup, templates or replacement syntax", () => {
  const literal = "<b>{{value}}</b> $& $1";
  const record = {
    nested: { literal, zero: 0, flag: false },
    value: "hidden",
    list: [123],
    nil: null,
  };
  expect(
    interpolateRecord(
      record,
      "{{ nested.literal }} · {{nested.zero}} / {{nested.flag}} {{nested.zero}}",
    ),
  ).toBe(literal + " · 0 / false 0");
  expect(
    interpolateRecord(record, "a{{nil}}{{nested}}{{unknown}}{{list}}b"),
  ).toBe("ab");
  expect(interpolateRecord(record, "{{value.toUpperCase()}}")).toBe(
    "{{value.toUpperCase()}}",
  );
});

it("keeps configured order, duplicate paths and independent visibility flags", () => {
  const fields = resolveFields({ a: { b: false }, count: 0 }, [
    { field: "count", label: "Count", card: false, details: true },
    { field: "a.b", label: "Flag", card: true, details: false },
    { field: "missing", label: "Missing", card: true, details: true },
    { field: "a.b", label: "Second", card: false, details: true },
    { field: "count", label: "Hidden", card: false, details: false },
  ]);
  expect(fields.map((f) => [f.label, f.value])).toEqual([
    ["Count", "0"],
    ["Flag", "false"],
    ["Missing", ""],
    ["Second", "false"],
  ]);
});

it("rejects prototype segments before resolving configured paths", () => {
  const data = structuredClone(bank);
  data.entities.customer.properties[0]!.field = "contact.__proto__.name";
  data.entities.customer.id = "constructor";
  data.entities.customer.actions.transfers.map.entities.result.path =
    "prototype";
  data.entities.customer.actions.transfers.map.links[0]!.id =
    "user.constructor";
  data.search[0]!.resultsPath = "constructor.items";
  expect(validateConfiguration(data).map((e) => e.path)).toEqual([
    "$.search[0].resultsPath",
    "$.entities.customer.id",
    "$.entities.customer.properties[0].field",
    "$.entities.customer.actions.transfers.map.entities.result.path",
    "$.entities.customer.actions.transfers.map.links[0].id",
  ]);
});
