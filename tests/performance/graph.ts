export const scales = { mvp: 1000, exploratory: 10000 } as const;
export type Scale = keyof typeof scales;

/** Pure, browser-compatible data for benchmarks, independent of engine state. */
export function createPerformanceGraph(scale: Scale, seed = 42) {
  if (!Object.hasOwn(scales, scale))
    throw new RangeError("Unknown graph scale");
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError("Expected an unsigned 32-bit seed");

  let state = seed;
  function sample(limit: number) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * limit);
  }

  const size = scales[scale];
  const entities = Array.from({ length: size }, (_, i) => ({
    id: "e" + i,
    type: "entity",
    title: "Entity " + i,
  }));
  const links = entities.flatMap(({ id }, index) => {
    // A directed ring guarantees reachability. Draw two additional destinations
    // without replacement, skipping zero (self) and one (the ring edge).
    const first = 2 + sample(size - 2);
    const second = 2 + sample(size - 3);
    return [1, first, second >= first ? second + 1 : second].map(
      (offset, slot) => ({
        id: "l" + (3 * index + slot),
        type: "connection",
        from: id,
        to: entities[(index + offset) % size]!.id,
      }),
    );
  });
  return { scale, seed, entities, links };
}
