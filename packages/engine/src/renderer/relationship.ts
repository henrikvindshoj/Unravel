import type { GraphMotion } from "./motion.js";
import { linkIdentity } from "../core/graph.js";
import { identity, midpoint, hitsCurve, type Route } from "./routes.js";
import type { Relationship, RelationshipKey } from "../core/graph.js";
import type { Point, Size, Viewport } from "./viewport.js";
import {
  interpolateRecord,
  resolveFields,
  type PropertyConfig,
  type TextField,
} from "../configuration/text.js";
import { cardRadius } from "./card.js";

export interface RelationshipConfig {
  properties?: readonly PropertyConfig[];
  label?: string;
  directed?: boolean;
  style?: "solid" | "dashed";
  color?: string;
}
export interface RelationshipDescription extends RelationshipKey {
  fields: TextField[];
  label: string;
  directed: boolean;
}
interface CardBounds {
  center: Point;
  model: Size;
}
export const labelFont = "500 12px system-ui";
export const spaciousFont = "600 16px system-ui";

// Distance from the centre along a unit ray, accounting for the rounded corner.
function extent({ width, height }: Size, ux: number, uy: number) {
  const x = Math.abs(ux),
    y = Math.abs(uy);
  const distance = Math.min(width / 2 / x, height / 2 / y);
  const cx = width / 2 - cardRadius,
    cy = height / 2 - cardRadius;
  if (distance * x <= cx || distance * y <= cy) return distance;
  const perpendicular = cx * y - cy * x;
  return (
    cx * x +
    cy * y +
    Math.sqrt(Math.max(0, cardRadius ** 2 - perpendicular ** 2))
  );
}

export function boundary(card: CardBounds, toward: Point) {
  const dx = toward.x - card.center.x,
    dy = toward.y - card.center.y;
  const distance = Math.hypot(dx, dy);
  const fraction = extent(card.model, dx / distance, dy / distance) / distance;
  if (fraction >= 1) return;
  return { x: card.center.x + fraction * dx, y: card.center.y + fraction * dy };
}

function geometry(
  a: CardBounds,
  b: CardBounds,
  { loop, lane, skew = 0 }: Route,
) {
  if (loop) {
    const x = a.center.x,
      y = a.center.y - a.model.height / 2;
    const spread = a.model.width * 0.32;
    return {
      from: { x: x - spread, y },
      to: { x: x + spread, y },
      control: { x, y: y - 200 - lane * 124 },
    };
  }
  const dx = b.center.x - a.center.x,
    dy = b.center.y - a.center.y;
  const distance = Math.hypot(dx, dy);
  if (!distance) return;
  const middle = midpoint(a.center, b.center);
  const bend = lane * 132;
  const control = lane
    ? {
        x: middle.x + skew * dx - (dy / distance) * bend,
        y: middle.y + skew * dy + (dx / distance) * bend,
      }
    : undefined;
  const from = boundary(a, control ?? b.center),
    to = boundary(b, control ?? a.center);
  if (!from || !to || (to.x - from.x) * dx + (to.y - from.y) * dy <= 0) return;
  return { from, to, control };
}

export function describeRelationship(
  link: Relationship,
  config: RelationshipConfig,
): RelationshipDescription {
  return {
    key: link.key,
    from: link.from,
    to: link.to,
    label: interpolateRecord(link.record, config.label ?? "").trim(),
    directed: config.directed ?? false,
    fields: resolveFields(link.record, config.properties ?? []),
  };
}

export function measureRelationship(
  link: Relationship | RelationshipDescription,
  a: CardBounds,
  b: CardBounds,
  config: RelationshipConfig,
  measure: (value: string) => number,
  route: Route = { loop: false, lane: 0 },
  spacious = false,
) {
  const path = geometry(a, b, route);
  if (!path) return;
  const { from, to, control } = path;
  const tangent = control ?? from;
  const length = Math.hypot(to.x - tangent.x, to.y - tangent.y);
  const ux = (to.x - tangent.x) / length,
    uy = (to.y - tangent.y) / length;
  const description =
    "record" in link ? describeRelationship(link, config) : link;
  const { label, directed } = description;
  const arrow = directed ? Math.min(spacious ? 14 : 10, length * 0.4) : 0;
  const width = label ? measure(label) + 12 : 0;
  const middle = midpoint(from, to);
  if (control) {
    const apex = midpoint(middle, control);
    middle.x = apex.x;
    middle.y = apex.y;
  } else {
    middle.x -= (ux * arrow) / 2;
    middle.y -= (uy * arrow) / 2;
  }
  const height = spacious ? 26 : 20;
  // Move the caption above a narrow gap so the arrow remains visible.
  if (
    !control &&
    label &&
    Math.abs(ux) * (length - arrow) < width + 6 &&
    Math.abs(uy) * (length - arrow) < height + 6
  ) {
    middle.y =
      Math.min(
        a.center.y - a.model.height / 2,
        b.center.y - b.model.height / 2,
      ) - 14;
  }
  return {
    description,
    spacious,
    via: undefined as Point[] | undefined,
    from,
    to,
    control,
    ux,
    uy,
    length,
    arrow,
    caption: { ...middle, width, height },
    dashed: config.style === "dashed",
    color:
      config.color && /^#[0-9a-f]{6}$/i.test(config.color)
        ? config.color
        : undefined,
  };
}
export type Line = NonNullable<ReturnType<typeof measureRelationship>>;
export function hitsLabel({ caption: c }: Line, p: Point) {
  return (
    c.width > 0 &&
    Math.abs(p.x - c.x) <= c.width / 2 &&
    Math.abs(p.y - c.y) <= c.height / 2
  );
}
export function hitsPath(line: Line, p: Point, zoom: number) {
  const { from, ux, uy, length, arrow, control, via } = line;
  if (via) {
    let a = from;
    for (const b of [...via, line.to]) {
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const t = Math.max(
        0,
        Math.min(
          1,
          ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1),
        ),
      );
      if (Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) <= 5 / zoom)
        return true;
      a = b;
    }
  }
  const start = via?.at(-1) ?? control ?? from;
  const x = p.x - start.x,
    y = p.y - start.y;
  const t = x * ux + y * uy;
  const along = Math.max(0, Math.min(length, t));
  return (
    (control
      ? hitsCurve(p, from, control, line.to, 5 / zoom)
      : Math.hypot(x - along * ux, y - along * uy) <= 5 / zoom) ||
    (arrow > 0 &&
      t >= length - arrow &&
      t <= length &&
      Math.abs(x * uy - y * ux) <= (length - t) * 0.48)
  );
}
export function drawRelationships(
  ctx: CanvasRenderingContext2D,
  lines: Line[],
  view: Viewport,
  light: boolean,
  focus?: string,
  motion?: GraphMotion,
) {
  // A quadratic stays inside the bounds of its endpoints and control point.
  // Leave room for arrowheads, the discovery halo and antialiasing.
  const pad = 12 + 1 / view.zoom;
  const left = -view.origin.x / view.zoom - pad;
  const right = (view.size.width - view.origin.x) / view.zoom + pad;
  const top = -view.origin.y / view.zoom - pad;
  const bottom = (view.size.height - view.origin.y) / view.zoom + pad;
  const opacity = ({ from, to }: RelationshipDescription) =>
    !focus || identity(from) === focus || identity(to) === focus ? 1 : 0.22;
  ctx.save();
  const accent = light ? "#08765e" : "#69e0c3";
  for (const {
    from,
    to,
    control,
    via,
    ux,
    uy,
    dashed,
    spacious,
    color,
    arrow,
    description,
  } of lines) {
    if (
      !via &&
      ((from.x < left && to.x < left && (!control || control.x < left)) ||
        (from.x > right && to.x > right && (!control || control.x > right)) ||
        (from.y < top && to.y < top && (!control || control.y < top)) ||
        (from.y > bottom && to.y > bottom && (!control || control.y > bottom)))
    )
      continue;
    const id = motion ? linkIdentity(description) : "";
    const strength = motion?.strength(id) ?? 0;
    ctx.globalAlpha =
      (motion?.opacity(id) ?? 1) * Math.max(strength, opacity(description));
    ctx.strokeStyle = color ?? (light ? "#738295" : "#778797");
    ctx.setLineDash(dashed ? [6, 4] : []);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    if (via) {
      ctx.lineJoin = "round";
      for (const p of via) ctx.lineTo(p.x, p.y);
    }
    if (control) ctx.quadraticCurveTo(control.x, control.y, to.x, to.y);
    else ctx.lineTo(to.x - ux * arrow * 0.7, to.y - uy * arrow * 0.7);
    if (strength) {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.setLineDash([]);
      ctx.lineCap = "round";
      ctx.lineWidth = 4 + 10 * strength;
      ctx.globalAlpha *= 0.22 * strength;
      ctx.stroke();
      ctx.restore();
    }
    ctx.lineWidth =
      (spacious ? Math.max(2.2, 1.35 / view.zoom) : 1.8) + 2.6 * strength;
    ctx.stroke();
    if (strength) {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.globalAlpha *= strength;
      ctx.stroke();
      ctx.restore();
    }
    if (
      arrow &&
      to.x >= left &&
      to.x <= right &&
      to.y >= top &&
      to.y <= bottom
    ) {
      const x = to.x - ux * arrow,
        y = to.y - uy * arrow,
        w = arrow * 0.48;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.moveTo(to.x, to.y);
      ctx.lineTo(x - uy * w, y + ux * w);
      ctx.lineTo(x + uy * w, y - ux * w);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.setLineDash([]);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const { caption: c, description, spacious } of lines) {
    // A displaced caption can be visible even when the path is outside.
    if (
      !c.width ||
      c.x + c.width / 2 < left ||
      c.x - c.width / 2 > right ||
      c.y + c.height / 2 < top ||
      c.y - c.height / 2 > bottom
    )
      continue;
    const id = motion ? linkIdentity(description) : "";
    const strength = motion?.strength(id) ?? 0;
    ctx.globalAlpha =
      (motion?.opacity(id) ?? 1) * Math.max(strength, opacity(description));
    ctx.fillStyle = light ? "#f4f7f9" : "#101317";
    ctx.beginPath();
    ctx.roundRect(c.x - c.width / 2, c.y - c.height / 2, c.width, c.height, 5);
    ctx.fill();
    if (strength) {
      ctx.save();
      ctx.globalAlpha *= strength;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = light ? "#394d61" : "#c3d0dc";
    ctx.font = spacious ? spaciousFont : labelFont;
    ctx.fillText(description.label, c.x, c.y);
  }
  ctx.restore();
}
