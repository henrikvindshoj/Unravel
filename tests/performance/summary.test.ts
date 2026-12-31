import { expect, it } from "vitest";
import { percentile, summarize } from "./summary";

it("reports nearest ranks without altering frame order", () => {
  const values = Array.from({ length: 40 }, (_, i) => 40 - i);
  expect(percentile(values, 0.5)).toBe(20);
  expect(percentile(values, 0.95)).toBe(38);
  expect(percentile(values, 0.99)).toBe(40);
  expect(values[0]).toBe(40);
  expect(() => percentile([], 0.5)).toThrow(RangeError);
  expect(() => percentile([NaN], 0.5)).toThrow(RangeError);
});

it("uses the median trial, pooled frames and highest available heap observation", () => {
  const sample = {
    loadMs: 1,
    mountMs: 1,
    fitMs: 1,
    settleMs: 1,
    zoom: 1,
    cards: { hits: 1, msPerPick: 0.1 },
    relationships: { hits: 1, msPerPick: 0.2 },
    framesMs: [10, 11],
    peakHeapBytes: null,
  };
  expect(summarize([sample]).peakHeapBytes).toBeNull();
  expect(
    summarize([
      sample,
      { ...sample, loadMs: 8, peakHeapBytes: 40 },
      { ...sample, loadMs: 2, framesMs: [30, 40], peakHeapBytes: 30 },
    ]),
  ).toMatchObject({
    loadMs: 2,
    frameP50Ms: 11,
    frameP95Ms: 40,
    peakHeapBytes: 40,
  });
});

it("recomputes the published interactive baseline from five complete trials per scale", async () => {
  const { default: baseline } =
    await import("../../docs/interactive-baseline.json");
  expect(baseline.results.map((r) => r.scale)).toEqual(["mvp", "exploratory"]);
  for (const { samples, summary } of baseline.results) {
    expect(samples).toHaveLength(5);
    for (const sample of samples) {
      expect(sample.framesMs).toHaveLength(40);
      expect(sample.cards.hits).toBeGreaterThan(0);
      expect(sample.relationships.hits).toBeGreaterThan(0);
    }
    expect(summarize(samples)).toEqual(summary);
  }
});
