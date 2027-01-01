import type { Point, Size } from "./viewport.js";
import { boundary, type Line } from "./relationship.js";
import type { Route } from "./routes.js";

interface Obstacle {
  center: Point;
  model: Size;
}
interface Plan {
  route: Route;
  at?: number;
  via?: Point[];
}

export interface Projection {
  plan?: Plan;
  from: Obstacle;
  to: Obstacle;
  route: Route;
  project: (route: Route) => Line | undefined;
}

function point(line: Line, t: number) {
  const { from: a, to: b, control: c } = line;
  if (line.via) {
    const scaled = t * (line.via.length + 1),
      index = Math.min(Math.floor(scaled), line.via.length);
    const start = line.via[index - 1] ?? a,
      end = line.via[index] ?? b;
    return {
      x: start.x + (end.x - start.x) * (scaled - index),
      y: start.y + (end.y - start.y) * (scaled - index),
    };
  }
  const u = 1 - t;
  return c
    ? {
        x: u * u * a.x + 2 * t * u * c.x + t * t * b.x,
        y: u * u * a.y + 2 * t * u * c.y + t * t * b.y,
      }
    : { x: u * a.x + t * b.x, y: u * a.y + t * b.y };
}

// Separating axes for a segment and an axis-aligned padded rectangle.
function intersects(a: Point, b: Point, center: Point, box: Size, gap: number) {
  const w = box.width / 2 + gap,
    h = box.height / 2 + gap;
  const x = a.x - center.x,
    y = a.y - center.y,
    dx = b.x - a.x,
    dy = b.y - a.y;
  return (
    Math.abs(x + dx / 2) <= w + Math.abs(dx) / 2 &&
    Math.abs(y + dy / 2) <= h + Math.abs(dy) / 2 &&
    Math.abs(dx * y - dy * x) <= w * Math.abs(dy) + h * Math.abs(dx)
  );
}

function touches(line: Line, center: Point, box: Size, gap: number) {
  if (line.via) {
    let a = line.from;
    for (const b of line.via) {
      if (intersects(a, b, center, box, gap)) return true;
      a = b;
    }
    return intersects(a, line.to, center, box, gap);
  }
  if (!line.control) return intersects(line.from, line.to, center, box, gap);
  // A chord spans 1/16 of the quadratic. Include its maximum deviation.
  const pad =
    gap +
    Math.hypot(
      line.from.x + line.to.x - 2 * line.control.x,
      line.from.y + line.to.y - 2 * line.control.y,
    ) /
      1024;
  let a = line.from;
  for (let i = 1; i <= 16; i++) {
    const b = point(line, i / 16);
    if (intersects(a, b, center, box, pad)) return true;
    a = b;
  }
  return false;
}

function overlaps(a: Point & Size, center: Point, box: Size, gap: number) {
  return (
    Math.abs(a.x - center.x) < (a.width + box.width) / 2 + gap &&
    Math.abs(a.y - center.y) < (a.height + box.height) / 2 + gap
  );
}

// Compare short chords of candidate curves. Oblique crossings cost less
// than hiding a caption, and almost parallel paths are hardest to follow.
function crossingCost(a: Line, b: Line) {
  const n = a.via ? a.via.length + 1 : a.control ? 6 : 1,
    m = b.via ? b.via.length + 1 : b.control ? 6 : 1;
  let p = a.from;
  for (let i = 1; i <= n; i++) {
    const q = point(a, i / n);
    let r = b.from;
    for (let j = 1; j <= m; j++) {
      const s = point(b, j / m);
      const ax = q.x - p.x,
        ay = q.y - p.y,
        bx = s.x - r.x,
        by = s.y - r.y;
      const det = ax * by - ay * bx;
      if (det) {
        const x = r.x - p.x,
          y = r.y - p.y;
        const t = (x * by - y * bx) / det,
          u = (x * ay - y * ax) / det;
        if (t > 0 && t <= 1 && u > 0 && u <= 1)
          return Math.abs(det) < 0.3 * Math.hypot(ax, ay) * Math.hypot(bx, by)
            ? 8
            : 2;
      }
      r = s;
    }
    p = q;
  }
  return 0;
}

function captionCost(
  c: Line["caption"],
  cards: Obstacle[],
  placed: Line[],
  gap: number,
) {
  let cost = 0;
  for (const card of cards)
    if (overlaps(c, card.center, card.model, gap))
      cost += overlaps(c, card.center, card.model, 1) ? 5000 : 120;
  for (const line of placed) {
    if (line.caption.width && overlaps(c, line.caption, line.caption, gap))
      cost += 500;
    if (touches(line, c, c, gap / 2)) cost += 100;
  }
  return cost;
}

// Try asymmetric controls only when a centred bend cannot clear a card.
// A control near one endpoint lets a path turn before a nearby obstruction.
const bends = [
  0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5, 3, -3, 4, -4, 5, -5, 6, -6,
  8, -8,
];
const candidates = [0, 0.48, -0.48].flatMap((skew) =>
  bends.map((delta) => ({ delta, skew })),
);

// Try the original lane first. Keep routing independent of the camera so
// picking, fit and PNG use the exact same path and caption as the canvas.
export function avoidObstacles(
  edge: Projection,
  cards: Obstacle[],
  placed: Line[],
  gap: number,
) {
  const { route, from, to } = edge;
  let best: Line | undefined,
    score = Infinity;
  for (const { delta, skew } of candidates) {
    if (skew && (score < 5000 || route.loop)) break;
    if (route.loop && delta < 0) continue;
    const lane = route.lane + delta;
    const plan: Plan = { route: { loop: route.loop, lane, skew } };
    const line = edge.project(plan.route);
    if (!line) continue;
    let cost = Math.abs(delta) * 3 + Math.abs(skew) * 10;
    if (cost >= score) continue;
    for (const card of cards) {
      if (card === from || card === to) continue;
      if (touches(line, card.center, card.model, gap))
        cost += touches(line, card.center, card.model, 1) ? 10000 : 180;
    }
    if (cost >= score) continue;
    for (const other of placed) {
      cost += crossingCost(line, other);
      if (cost >= score) break;
      if (
        other.caption.width &&
        touches(line, other.caption, other.caption, gap / 2)
      )
        cost += 100;
      // Discourage coincident runs, even on unlabelled parallel edges.
      const mid = point(other, 0.5);
      if (touches(line, mid, { width: 2, height: 2 }, gap / 2)) cost += 20;
    }
    if (cost >= score) continue;
    if (line.caption.width) {
      let label = line.caption;
      let penalty = captionCost(label, cards, placed, gap);
      if (penalty)
        for (const t of [0.36, 0.64, 0.22, 0.78]) {
          const alt = { ...line.caption, ...point(line, t) };
          const candidate =
            captionCost(alt, cards, placed, gap) + Math.abs(t - 0.5) * 5;
          if (candidate < penalty) {
            plan.at = t;
            label = alt;
            penalty = candidate;
          }
        }
      line.caption = label;
      cost += penalty;
    }
    if (cost < score) {
      score = cost;
      best = line;
      edge.plan = plan;
    }
    if (score === 0) break;
  }
  if (best && score >= 5000 && !route.loop && cards.length <= 60) {
    const via = detour(edge, cards, gap);
    if (via && applyDetour(edge, best, via)) {
      edge.plan = { route, via };
      Object.assign(best.caption, point(best, 0.5));
    }
  }
  return best;
}

// Keep the chosen side during the transition rather than switching back
// and forth as obstacles move. Recheck the final geometry at rest.
export function interpolateRoute(edge: Projection, progress: number) {
  const { route, plan } = edge;
  if (!plan) return edge.project(route);
  const line = edge.project({
    loop: route.loop,
    lane: route.lane + (plan.route.lane - route.lane) * progress,
    skew: (plan.route.skew ?? 0) * progress,
  });
  if (line && plan.via) {
    const via = plan.via.map((p, i) => {
      const start = point(line, (i + 1) / (plan.via!.length + 1));
      return {
        x: start.x + progress * (p.x - start.x),
        y: start.y + progress * (p.y - start.y),
      };
    });
    if (applyDetour(edge, line, via))
      Object.assign(line.caption, via[Math.floor(via.length / 2)]);
  }
  if (line && plan.at !== undefined)
    Object.assign(line.caption, point(line, 0.5 + (plan.at - 0.5) * progress));
  return line ?? edge.project(route);
}

// Later paths can obscure earlier labels. Slide those labels along their
// own path once all segments are known, retaining clear positions.
export function clearCaptions(lines: Line[], cards: Obstacle[], gap: number) {
  for (const line of lines) {
    if (!line.caption.width) continue;
    const others = lines.filter((other) => other !== line);
    let score = captionCost(line.caption, cards, others, gap);
    for (let i = 1; i <= 18 && score; i++) {
      const t = 0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.05;
      const candidate = { ...line.caption, ...point(line, t) };
      const cost = captionCost(candidate, cards, others, gap);
      if (cost < score) {
        score = cost;
        line.caption = candidate;
      }
    }
  }
}

// A single quadratic cannot thread a corridor of pinned cards. Search the
// visibility graph of padded corners only for those unresolved paths.
function detour(edge: Projection, cards: Obstacle[], gap: number) {
  const points = [edge.from.center, edge.to.center];
  for (const { center, model } of cards) {
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        points.push({
          x: center.x + sx * (model.width / 2 + gap + 1),
          y: center.y + sy * (model.height / 2 + gap + 1),
        });
  }
  const distance = points.map(() => Infinity),
    parent = new Map<number, number>(),
    closed = new Set<number>();
  distance[0] = 0;
  while (true) {
    let current = -1,
      shortest = Infinity;
    for (const [i, d] of distance.entries())
      if (!closed.has(i) && d < shortest) {
        shortest = d;
        current = i;
      }
    if (current < 0) return;
    if (current === 1) {
      const via: Point[] = [];
      for (let i = parent.get(1); i; i = parent.get(i)) via.unshift(points[i]!);
      return via.length ? via : undefined;
    }
    closed.add(current);
    const a = points[current]!;
    for (const [j, b] of points.entries()) {
      if (closed.has(j)) continue;
      const d = shortest + Math.hypot(b.x - a.x, b.y - a.y) + 12;
      if (d >= distance[j]!) continue;
      if (
        cards.some(
          (c) =>
            !(
              (current === 0 && c === edge.from) ||
              (j === 1 && c === edge.to)
            ) && intersects(a, b, c.center, c.model, gap),
        )
      )
        continue;
      distance[j] = d;
      parent.set(j, current);
    }
  }
}
function applyDetour(edge: Projection, line: Line, via: Point[]) {
  const end = via[via.length - 1]!;
  const from = boundary(edge.from, via[0]!),
    to = boundary(edge.to, end);
  if (!from || !to) return false;
  const length = Math.hypot(to.x - end.x, to.y - end.y);
  if (!length) return false;
  Object.assign(line, {
    via,
    from,
    to,
    control: undefined,
    length,
    ux: (to.x - end.x) / length,
    uy: (to.y - end.y) / length,
    arrow: Math.min(length * 0.4, line.arrow),
  });
  return true;
}
