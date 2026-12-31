export function percentile(values: number[], p: number) {
  if (
    !values.length ||
    values.some((n) => !Number.isFinite(n) || n < 0) ||
    !(p > 0 && p <= 1)
  )
    throw new RangeError("Invalid percentile sample");
  return [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1]!;
}

type Sample = Awaited<ReturnType<Window["measure"]>>;
export function summarize(samples: Sample[]) {
  const median = (read: (s: Sample) => number) =>
    percentile(samples.map(read), 0.5);
  const frames = samples.flatMap((s) => s.framesMs);
  const peaks = samples.flatMap((s) => s.peakHeapBytes ?? []);
  return {
    loadMs: median((s) => s.loadMs),
    mountMs: median((s) => s.mountMs),
    settleMs: median((s) => s.settleMs),
    fitMs: median((s) => s.fitMs),
    cardMs: median((s) => s.cards.msPerPick),
    relationshipMs: median((s) => s.relationships.msPerPick),
    frameP50Ms: percentile(frames, 0.5),
    frameP95Ms: percentile(frames, 0.95),
    frameP99Ms: percentile(frames, 0.99),
    peakHeapBytes: peaks.length ? Math.max(...peaks) : null,
  };
}
