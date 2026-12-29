import { expect, it } from "vitest";
import {
  describeCard,
  measureCard,
  type CardConfig,
} from "../packages/engine/src/renderer/card";
import { bankingPreview } from "../apps/web/src/demo/preview";
const field = (field: string) => ({
  field,
  label: field,
  card: true,
  details: true,
});
const config: CardConfig = {
  label: "Device",
  title: "{{profile.name}}",
  icon: "Laptop",
  color: "#69e0c3",
  properties: [],
};
const key = { type: "test", id: "001" };
const measure = (text: string) => Array.from(text).length * 8;

it("bounds titles, subtitles and ordered rows without changing the inspected values", () => {
  const long = "🚲".repeat(90);
  const card = describeCard(
    { key, record: { profile: { name: long }, a: false, b: 0, c: long } },
    {
      ...config,
      subtitle: "{{c}}",
      properties: [
        field("b"),
        field("a"),
        field("missing"),
        field("c"),
        ...Array.from({ length: 10 }, (_, i) => field(String(i))),
      ],
    },
  );
  const model = measureCard(card, measure);
  expect(model.width).toBe(280);
  expect(model.height).toBeLessThanOrEqual(220);
  expect(model.title).toMatch(/^🚲+…$/u);
  expect(model.subtitle).toBe(model.title);
  expect(model.rows.map((r) => r.value)).toEqual([
    "0",
    "false",
    "—",
    expect.stringMatching(/…$/),
    "—",
  ]);
  expect(card.title).toBe(long);
  expect(card.fields[3]?.value).toBe(long);
  expect(card.fields).toHaveLength(14);
});
it("handles missing titles and respects display flags and available label space", () => {
  const entity = { key, record: {} };
  expect(measureCard(describeCard(entity, config), measure)).toMatchObject({
    title: "001",
    width: 176,
    height: 76,
  });
  const card = describeCard(entity, {
    ...config,
    properties: [
      field("Serial number"),
      { ...field("more"), card: false },
      { ...field("hidden"), card: false, details: false },
    ],
  });
  expect(card.fields.map((f) => f.field)).toEqual(["Serial number", "more"]);
  expect(measureCard(card, measure).rows).toEqual([
    { label: "Serial number", value: "—" },
  ]);
});
it("derives shared devices, directed transfers and joint ownership from the fixture", () => {
  const { views, results } = bankingPreview();
  expect(results).toHaveLength(1940);
  expect(views.map((v) => v.links.length)).toEqual([6, 6, 6, 6, 4, 8]);
  const sources = (index: number, target: string) =>
    views[index]!.links.filter((l) => l.to.id === target).map((l) => l.from.id);
  expect(sources(0, "D001")).toEqual(["U101", "U103"]);
  expect(sources(1, "U101")).toEqual(["P403"]);
  expect(sources(2, "C003")).toEqual(["P404", "P405", "P406"]);
  expect(sources(3, "A180")).toEqual(["C001", "C002"]);
});
