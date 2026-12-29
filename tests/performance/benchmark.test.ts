import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";
import baseline from "../../docs/fixture-baseline.json";

it("replays the recorded fixture data and reports five measured samples per phase", () => {
  const output = execFileSync(
    process.execPath,
    ["tests/performance/benchmark.ts", String(baseline.seed)],
    { encoding: "utf8" },
  );
  const report: typeof baseline = JSON.parse(output);
  expect(report.seed).toBe(42);
  expect(report.trials).toBe(5);
  expect(report.warmups).toBe(3);
  expect(report.results).toHaveLength(2);
  for (const { scale, entities, links, bytes, sha256 } of baseline.results) {
    const result = report.results.find((r) => r.scale === scale);
    expect(result).toMatchObject({ scale, entities, links, bytes, sha256 });
    for (const phase of [result!.generation, result!.serialization]) {
      expect(phase.samplesMs).toHaveLength(report.trials);
      expect(phase.samplesMs.every((n) => Number.isFinite(n) && n >= 0)).toBe(
        true,
      );
      expect(phase.medianMs).toBe(
        [...phase.samplesMs].sort((a, b) => a - b)[2],
      );
    }
  }
});
