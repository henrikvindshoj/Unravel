import { expect, it } from "vitest";
import type { Configuration } from "@unravel/engine";
import { bankingPreview, configuration } from "./demo/preview";
import { parseInstant, timeModel, timeScale } from "./timeModel";
it("accepts absolute instants and valid calendar days only", () => {
  for (const bad of [
    "2026-02-29",
    "2025-01-01T04:30",
    "not a date",
    1234,
    null,
    "2024-06-31T14:00:00Z",
  ])
    expect(parseInstant(bad)).toBeUndefined();
  expect(parseInstant("2024-02-29")).toBe(Date.UTC(2024, 1, 29));
  expect(parseInstant("2026-01-01T03:00:00+02:00")).toBe(
    Date.UTC(2026, 0, 1, 1),
  );
});
it("uses payment times, typed card positions and direct relationship dates", () => {
  const views = bankingPreview().views;
  const get = (name: string) => {
    const v = views.find((view) => view.name === name)!;
    return timeModel(
      { entities: v.entities, relationships: v.links },
      v.entities.map(({ key }) => ({ key, ...v.positions.get(key.id)! })),
      configuration as Configuration,
    );
  };
  const cycle = get("Payment cycle");
  expect(cycle.dates).toEqual([1, 2, 3].map((h) => Date.UTC(2026, 0, 1, h)));
  expect(cycle.nodes.filter((n) => n.time === undefined)).toHaveLength(3);
  expect(cycle.nodes.find((n) => n.title === "Henrik Larsen")?.y).toBe(-210);
  expect(cycle.links.every((l) => l.time !== undefined)).toBe(true);
  expect(get("Shared device").dates).toEqual([]);
  expect(get("Parallel transfers").dates.length).toBeGreaterThan(1);
});
it("preserves endpoints with adaptive and uniform spacing", () => {
  expect(timeScale([0, 100, 500], false)).toEqual([0, 1 / 3, 1]);
  expect(timeScale([0, 100, 500], true)).toEqual([0, 0.5, 1]);
});
