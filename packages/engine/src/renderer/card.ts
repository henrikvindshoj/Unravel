import type { Entity } from "../core/graph.js";
import type { Point } from "./viewport.js";

export interface CardConfig {
  label: string;
  title: string;
  subtitle?: string;
  color: string;
  icon: string;
  properties: readonly {
    field: string;
    label: string;
    card: boolean;
    details: boolean;
  }[];
}

function read(record: unknown, path: string): string {
  let value = record;
  for (const part of path.split(".")) {
    if (
      !value ||
      typeof value !== "object" ||
      !Object.hasOwn(value, part) ||
      ["__proto__", "prototype", "constructor"].includes(part)
    )
      return "";
    value = (value as Record<string, unknown>)[part];
  }
  return typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
    ? String(value)
    : "";
}

export const cardRadius = 14;
export function interpolateRecord(record: unknown, text: string) {
  return text.replace(/{{\s*([\w.-]+)\s*}}/g, (_, path: string) =>
    read(record, path),
  );
}
export function describeCard(entity: Entity, config: CardConfig) {
  const interpolate = (text: string) => interpolateRecord(entity.record, text);
  return {
    key: entity.key,
    label: config.label,
    title: interpolate(config.title).trim() || entity.key.id,
    subtitle: interpolate(config.subtitle ?? "").trim(),
    icon: config.icon,
    color: /^#[0-9a-f]{6}$/i.test(config.color) ? config.color : "#69e0c3",
    fields: config.properties
      .filter((p) => p.card || p.details)
      .map((p) => ({ ...p, value: read(entity.record, p.field) || "—" })),
  };
}
export type CardDescription = ReturnType<typeof describeCard>;

const fonts = {
  label: "600 12px system-ui",
  title: "600 16px system-ui",
  text: "13px system-ui",
};
type Measure = (text: string, font: string) => number;

export function ellipsize(
  value: string,
  width: number,
  measure: (value: string) => number,
) {
  if (measure(value) <= width) return value;
  const chars = Array.from(value);
  let lo = 0,
    hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(chars.slice(0, mid).join("") + "…") <= width) lo = mid;
    else hi = mid - 1;
  }
  return chars.slice(0, lo).join("") + "…";
}

export function measureCard(card: CardDescription, measure: Measure) {
  const fields = card.fields.filter((p) => p.card);
  const header = card.subtitle ? 86 : 66;
  const limit = Math.floor((220 - header - 18) / 23);
  const visible = fields.slice(0, limit);
  const width = Math.min(
    280,
    Math.ceil(
      Math.max(
        176,
        78 + measure(card.title, fonts.title),
        78 + measure(card.label, fonts.label),
        78 + measure(card.subtitle, fonts.text),
        ...visible.map(
          (p) =>
            48 + measure(p.label, fonts.text) + measure(p.value, fonts.text),
        ),
      ),
    ),
  );
  const cut = (s: string, w: number, font = fonts.text) =>
    ellipsize(s, w, (v) => measure(v, font));
  return {
    card,
    width,
    height: visible.length ? header + 18 + 23 * visible.length : header + 10,
    header,
    title: cut(card.title, width - 78, fonts.title),
    label: cut(card.label, width - 78, fonts.label),
    subtitle: cut(card.subtitle, width - 78),
    rows: visible.map((p) => {
      const labelWidth = Math.min(
        Math.max(
          (width - 48) * 0.46,
          width - 48 - measure(p.value, fonts.text),
        ),
        measure(p.label, fonts.text),
      );
      return {
        label: cut(p.label, labelWidth),
        value: cut(p.value, width - 48 - labelWidth),
      };
    }),
  };
}
export type MeasuredCard = ReturnType<typeof measureCard>;

// Local vector paths use a 24-unit view box. Configuration selects a name only.
const paths: Record<string, string> = {
  UserRound: "M16 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0 M4 21a8 7 0 0 1 16 0",
  Laptop: "M4 16V5Q4 4 5 4H19Q20 4 20 5V16ZM4 16L2 20H22L20 16",
  Building2: "M4 21V3H15V21M15 9H20V21M2 21H22 M8 7H11M8 11H11M8 15H11",
  Landmark: "M2 9L12 3L22 9ZM5 12V18M12 12V18M19 12V18M2 21H22",
  MapPin:
    "M12 22Q4 15 4 10A8 8 0 1 1 20 10Q20 15 12 22ZM15 10A3 3 0 1 1 9 10A3 3 0 1 1 15 10",
  ArrowRightLeft: "M3 7H21L16 2M21 17H3L8 22",
};
export function drawCard(
  ctx: CanvasRenderingContext2D,
  model: MeasuredCard,
  center: Point,
  light: boolean,
) {
  const { width: w, height: h, card, header } = model;
  const text = light ? "#172733" : "#eef3f6",
    muted = light ? "#546373" : "#a1acb9",
    line = light ? "#d5dce2" : "#353e47";
  const ink = light
    ? "#" +
      card.color
        .slice(1)
        .match(/../g)!
        .map((v) =>
          Math.round(parseInt(v, 16) * 0.5)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    : card.color;
  ctx.save();
  ctx.translate(center.x - w / 2, center.y - h / 2);
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, cardRadius);
  ctx.fillStyle = light ? "#ffffff" : "#1c222a";
  ctx.shadowColor = light ? "#22334418" : "#00000040";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.fill();
  ctx.shadowBlur = ctx.shadowOffsetY = 0;
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = line;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = card.color + (light ? "40" : "22");
  ctx.beginPath();
  ctx.roundRect(15, 15, 36, 36, 10);
  ctx.fill();
  ctx.save();
  ctx.translate(22, 22);
  ctx.scale(22 / 24, 22 / 24);
  ctx.lineWidth = 1.8;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = ink;
  ctx.stroke(
    new Path2D(
      Object.hasOwn(paths, card.icon)
        ? paths[card.icon]
        : "M12 2L22 12L12 22L2 12Z",
    ),
  );
  ctx.restore();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = fonts.label;
  ctx.fillStyle = ink;
  ctx.fillText(model.label, 62, 21);
  ctx.font = fonts.title;
  ctx.fillStyle = text;
  ctx.fillText(model.title, 62, 42);
  ctx.font = fonts.text;
  ctx.fillStyle = muted;
  if (model.subtitle) ctx.fillText(model.subtitle, 62, 63);
  if (model.rows.length) {
    ctx.fillStyle = line;
    ctx.fillRect(15, header - 4, w - 30, 1);
  }
  model.rows.forEach((row, i) => {
    const y = header + 15 + 23 * i;
    ctx.fillStyle = muted;
    ctx.textAlign = "left";
    ctx.fillText(row.label, 16, y);
    ctx.fillStyle = text;
    ctx.textAlign = "right";
    ctx.fillText(row.value, w - 16, y);
  });
  ctx.restore();
}
