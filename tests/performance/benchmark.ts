import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpus, platform, arch, release } from "node:os";
import { createPerformanceGraph, type Scale } from "./graph.ts";

const seed = Number(process.argv[2] ?? 42);
const warmups = 3;
const trials = 5;

function summary(samples: number[]) {
  const median = [...samples].sort((a, b) => a - b)[
    Math.floor(samples.length / 2)
  ]!;
  return { medianMs: median, samplesMs: samples };
}

function measure(scale: Scale) {
  let entities = 0,
    links = 0;
  const generation: number[] = [],
    serialization: number[] = [];
  let fingerprint: string | undefined;
  let bytes = 0;
  for (let i = 0; i < warmups + trials; i++) {
    const start = performance.now();
    const graph = createPerformanceGraph(scale, seed);
    const generated = performance.now();
    const json = JSON.stringify(graph);
    const end = performance.now();
    const hash = createHash("sha256").update(json).digest("hex");
    if (fingerprint !== undefined && hash !== fingerprint)
      throw new Error("Non-repeatable graph");
    fingerprint = hash;
    entities = graph.entities.length;
    links = graph.links.length;
    bytes = Buffer.byteLength(json);
    if (i >= warmups) {
      generation.push(Number((generated - start).toFixed(4)));
      serialization.push(Number((end - generated).toFixed(4)));
    }
  }
  return {
    scale,
    entities,
    links,
    bytes,
    sha256: fingerprint,
    generation: summary(generation),
    serialization: summary(serialization),
  };
}

function revision() {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unavailable";
  }
}
console.log(
  JSON.stringify(
    {
      capturedAt: new Date().toISOString(),
      revision: revision(),
      node: process.version,
      platform: platform(),
      release: release(),
      arch: arch(),
      cpu: cpus()[0]?.model,
      seed,
      warmups,
      trials,
      results: [measure("mvp"), measure("exploratory")],
    },
    null,
    2,
  ),
);
