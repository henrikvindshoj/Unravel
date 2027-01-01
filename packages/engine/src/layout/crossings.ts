import type { Bounds } from "./collision.js";

interface Body {
  x: number;
  y: number;
  bounds?: Bounds;
  fixed?: boolean;
}
interface Link {
  source: Body;
  target: Body;
}

function side(a: Body, b: Body, p: Body) {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}
function crosses(
  { source: a, target: b }: Link,
  { source: c, target: d }: Link,
) {
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

// A straight path through a card will need a detour, which can introduce
// crossings that a centre-to-centre intersection count misses.
function blocked({ source: a, target: b }: Link, p: Body) {
  if (!p.bounds || p === a || p === b) return false;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const w = p.bounds.width / 2 + 12,
    h = p.bounds.height / 2 + 12;
  return (
    Math.abs(a.x + b.x - 2 * p.x) < Math.abs(dx) + 2 * w &&
    Math.abs(a.y + b.y - 2 * p.y) < Math.abs(dy) + 2 * h &&
    Math.abs(side(a, b, p)) < Math.abs(dx) * h + Math.abs(dy) * w
  );
}

// Prefer clear paths. Link length breaks close ties, with a small threshold
// on accepted improvements to avoid shuffling for negligible gains.
function score(nodes: Body[], links: Link[], limit: number) {
  let cost = 0;
  for (let i = 0; i < links.length; i++) {
    const edge = links[i]!,
      { source: a, target: b } = edge;
    cost += Math.hypot(a.x - b.x, a.y - b.y) / 5000;
    for (let j = 0; j < i; j++) if (crosses(edge, links[j]!)) cost++;
    for (const p of nodes) if (blocked(edge, p)) cost += 1.2;
    if (cost >= limit) break;
  }
  return cost;
}

// Trial moves affect copies only. A swap can escape a local minimum where
// rectangle collision would otherwise prevent neighbours passing each other.
export function planMoves(nodes: Body[], links: Link[], gap: number) {
  const copies = new Map(nodes.map((n) => [n, { ...n }]));
  const cards = [...copies.values()];
  const edges = links.map((e) => ({
    source: copies.get(e.source)!,
    target: copies.get(e.target)!,
  }));
  const movable = cards.filter((p) => !p.fixed);
  const fits = (p: Body) =>
    cards.every(
      (q) =>
        p === q ||
        !p.bounds ||
        !q.bounds ||
        Math.abs(p.x - q.x) >= (p.bounds.width + q.bounds.width) / 2 + gap ||
        Math.abs(p.y - q.y) >= (p.bounds.height + q.bounds.height) / 2 + gap,
    );
  let best = score(cards, edges, Infinity);
  for (const p of movable) {
    const incident = edges.filter((e) => e.source === p || e.target === p);
    if (
      !incident.length ||
      !incident.some(
        (e) =>
          edges.some((f) => crosses(e, f)) || cards.some((q) => blocked(e, q)),
      )
    )
      continue;
    const { x, y } = p;
    let dest = { x, y },
      swap: Body | undefined;
    const trial = (tx: number, ty: number, q?: Body) => {
      p.x = tx;
      p.y = ty;
      if (q) {
        q.x = x;
        q.y = y;
      }
      if (fits(p) && (!q || fits(q))) {
        const value = score(cards, edges, best);
        if (value + 0.15 < best) {
          best = value;
          dest = { x: tx, y: ty };
          swap = q;
        }
      }
      if (q) {
        q.x = tx;
        q.y = ty;
      }
    };
    for (const q of movable) if (q !== p) trial(q.x, q.y, q);
    for (const r of [1, 2])
      for (let i = 0; i < 12; i++) {
        const angle = (Math.PI * i) / 6;
        trial(x + 400 * r * Math.cos(angle), y + 260 * r * Math.sin(angle));
      }
    Object.assign(p, dest);
    if (swap) Object.assign(swap, { x, y });
  }
  const moves = nodes.flatMap((node) => {
    const dest = copies.get(node)!;
    return dest.x === node.x && dest.y === node.y ? [] : [{ node, dest }];
  });
  return (strength: number) => {
    for (const { node, dest } of moves) {
      if (node.fixed) continue;
      node.x += (dest.x - node.x) * strength;
      node.y += (dest.y - node.y) * strength;
    }
  };
}
