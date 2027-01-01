import type { Bounds } from "./collision.js";

interface Body {
  x: number;
  y: number;
  fixed?: boolean;
  bounds?: Bounds;
}

interface Spring {
  source: Body;
  target: Body;
  labelWidth: number;
}

// Push both sides of an obstruction apart. The contact point on a link
// moves with its endpoints, so a pin transfers the load to the other end.
function shift(p: Body, x: number, y: number) {
  if (p.fixed) return;
  p.x += x;
  p.y += y;
}

export function clearConnections(
  nodes: Body[],
  springs: Spring[],
  gap: number,
  strength: number,
) {
  for (const { source: a, target: b, labelWidth } of springs) {
    if (!a.bounds || !b.bounds) continue;
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (!length) continue;
    const ux = dx / length,
      uy = dy / length;
    // Leave room between facing card edges for a caption and arrow.
    const extra = 2 * gap + 12;
    const need = Math.min(
      ((a.bounds.width + b.bounds.width) / 2 + labelWidth + extra) /
        Math.abs(ux),
      ((a.bounds.height + b.bounds.height) / 2 +
        (labelWidth ? 20 : 0) +
        extra) /
        Math.abs(uy),
    );
    if (need > length) {
      const d = Math.min(14, (need - length) * 0.32) * strength;
      shift(a, -ux * d, -uy * d);
      shift(b, ux * d, uy * d);
    }
    for (const p of nodes) {
      if (p === a || p === b || !p.bounds) continue;
      const x = p.x - a.x,
        y = p.y - a.y;
      const t = (x * ux + y * uy) / length;
      if (t <= 0 || t >= 1) continue;
      // Project the whole rectangle onto the normal, not just its centre.
      const distance = y * ux - x * uy;
      const radius =
        (Math.abs(uy) * p.bounds.width + Math.abs(ux) * p.bounds.height) / 2;
      const penetration = radius + gap - Math.abs(distance);
      if (penetration <= 0) continue;
      const force =
        Math.min(9, penetration * 0.22) * strength * (distance < 0 ? -1 : 1);
      const fx = -uy * force,
        fy = ux * force;
      shift(p, fx, fy);
      shift(a, -fx * (1 - t), -fy * (1 - t));
      shift(b, -fx * t, -fy * t);
    }
  }
}

// A caption rides near the midpoint of its spring. Displace both endpoints
// together so competing captions drift apart without stretching the links.
export function separateCaptions(
  springs: Spring[],
  gap: number,
  strength: number,
) {
  for (let i = 0; i < springs.length; i++) {
    const a = springs[i]!;
    if (!a.labelWidth) continue;
    for (let j = 0; j < i; j++) {
      const b = springs[j]!;
      if (!b.labelWidth) continue;
      const dx = (a.source.x + a.target.x - b.source.x - b.target.x) / 2;
      const dy = (a.source.y + a.target.y - b.source.y - b.target.y) / 2;
      const x = (a.labelWidth + b.labelWidth) / 2 + gap - Math.abs(dx),
        y = 26 + gap - Math.abs(dy);
      if (x <= 0 || y <= 0) continue;
      const fx =
        x < y ? Math.min(x * 0.25, 4) * strength * (dx < 0 ? -1 : 1) : 0;
      const fy =
        x < y ? 0 : Math.min(y * 0.25, 4) * strength * (dy < 0 ? -1 : 1);
      shift(a.source, fx, fy);
      shift(a.target, fx, fy);
      shift(b.source, -fx, -fy);
      shift(b.target, -fx, -fy);
    }
  }
}
