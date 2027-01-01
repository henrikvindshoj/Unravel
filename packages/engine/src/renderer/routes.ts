import type { GraphKey, Relationship } from "../core/graph.js";
import type { Point } from "./viewport.js";

export const identity = ({ type, id }: GraphKey) => JSON.stringify([type, id]);
export type Route = { loop: boolean; lane: number; skew?: number };

// Group both directions together. Sorting on complete keys, never record
// values or snapshot order, keeps a refresh from swapping the lanes.
export function routeRelationships(links: readonly Relationship[]) {
  const groups = new Map<string, Relationship[]>();
  const routes = new Map<Relationship, Route>();
  for (const link of links) {
    const pair = JSON.stringify(
      [identity(link.from), identity(link.to)].sort(),
    );
    const group = groups.get(pair) ?? [];
    group.push(link);
    groups.set(pair, group);
  }
  for (const group of groups.values()) {
    const first = group[0]!;
    const loop = identity(first.from) === identity(first.to);
    const sorted = group
      .map((link) => ({
        link,
        key: JSON.stringify([identity(link.from), identity(link.key)]),
      }))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    sorted.forEach(({ link }, index) => {
      // Skip the centre lane for bundles, so every member has its own curve.
      const rank = index - Math.floor(group.length / 2);
      const offset = rank >= 0 ? rank + 1 : rank;
      const sign = identity(link.from) < identity(link.to) ? 1 : -1;
      routes.set(link, {
        loop,
        lane: loop ? index : group.length === 1 ? 0 : offset * sign,
      });
    });
  }
  return routes;
}

export function midpoint(a: Point, b: Point) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

// Split at t=1/2 until the chord is accurate to a fraction of a CSS pixel.
// Reject distant control hulls first, even at high zoom.
export function hitsCurve(
  p: Point,
  a: Point,
  c: Point,
  b: Point,
  r: number,
  depth = 0,
): boolean {
  if (
    p.x < Math.min(a.x, b.x, c.x) - r ||
    p.x > Math.max(a.x, b.x, c.x) + r ||
    p.y < Math.min(a.y, b.y, c.y) - r ||
    p.y > Math.max(a.y, b.y, c.y) + r
  )
    return false;
  const chord = midpoint(a, b);
  if (depth >= 18 || Math.hypot(chord.x - c.x, chord.y - c.y) < r * 0.05) {
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const t = Math.max(
      0,
      Math.min(
        1,
        ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1),
      ),
    );
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) <= r;
  }
  const ac = midpoint(a, c),
    cb = midpoint(c, b),
    m = midpoint(ac, cb);
  return (
    hitsCurve(p, a, ac, m, r, depth + 1) || hitsCurve(p, m, cb, b, r, depth + 1)
  );
}
