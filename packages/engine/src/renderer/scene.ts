import type { GraphMotion } from "./motion.js";
import type { Placement } from "../core/edits.js";
import type { Layout } from "../layout/force.js";
import { identity, routeRelationships } from "./routes.js";
import {
  measureRelationship,
  describeRelationship,
  drawRelationships,
  hitsLabel,
  hitsPath,
  labelFont,
  type Line,
  type RelationshipConfig,
} from "./relationship.js";
import type { Entity, GraphKey, Relationship } from "../core/graph.js";
import {
  cardRadius,
  describeCard,
  drawCard,
  measureCard,
  type CardConfig,
  type MeasuredCard,
} from "./card.js";
import type { Point, Viewport } from "./viewport.js";

export interface CardOptions {
  cards: Readonly<Record<string, CardConfig>>;
  relationships?: Readonly<Record<string, RelationshipConfig>>;
  physics?: {
    seed: number;
    spacing?: number;
    fixed?: (key: GraphKey) => boolean;
    reducedMotion?: boolean;
    onSettling?: (active: boolean) => void;
  };
  position?: (key: GraphKey, index: number) => Point;
}
export interface SceneSource extends CardOptions {
  placement?: (key: GraphKey) => Placement | undefined;
  read: () => { entities: Entity[]; relationships: Relationship[] };
}
interface Node {
  pinned: boolean;
  target: Point;
  center: Point;
  model: MeasuredCard;
}

export class CardScene {
  readonly #adjacent = new Map<string, Set<string>>();
  readonly nodes: Node[] = [];
  readonly #byKey = new Map<string, Node>();
  readonly lines: Line[] = [];
  readonly #project: (() => Line | undefined)[] = [];
  readonly #positions: (() => void)[] = [];
  constructor(
    ctx: CanvasRenderingContext2D,
    source: SceneSource,
    layout?: Layout,
  ) {
    const { entities, relationships } = source.read();
    const byKey = this.#byKey;
    const columns = Math.ceil(Math.sqrt(entities.length));
    entities.forEach((entity, i) => {
      const { key } = entity;
      const id = identity(key);
      const center = source.position?.(key, i) ?? {
        x: ((i % columns) - (columns - 1) / 2) * 310,
        y:
          (Math.floor(i / columns) -
            (Math.ceil(entities.length / columns) - 1) / 2) *
          250,
      };
      const config = Object.hasOwn(source.cards, key.type)
        ? source.cards[key.type]
        : undefined;
      const card = describeCard(
        entity,
        config ?? {
          label: key.type,
          title: "",
          icon: "",
          color: "#69e0c3",
          properties: [],
        },
      );
      const model = measureCard(card, (value, font) => {
        ctx.font = font;
        return ctx.measureText(value).width;
      });
      const saved = source.placement?.(key);
      const pinned = saved?.pinned ?? source.physics?.fixed?.(key) ?? false;
      const node = {
        target: center,
        center:
          saved && (pinned || !layout) ? { x: saved.x, y: saved.y } : center,
        model,
        pinned,
      };
      byKey.set(id, node);
      this.#adjacent.set(id, new Set([id]));
      if (layout)
        this.#positions.push(() => {
          node.center = layout.position(id);
        });
      this.nodes.push(node);
    });
    layout?.update(
      this.nodes.map(({ model, center, target, pinned }) => ({
        id: identity(model.card.key),
        bounds: { width: model.width, height: model.height },
        fixed: pinned,
        ...(pinned && target !== center ? { pin: center } : {}),
        ...(source.position ? { target } : {}),
      })),
      relationships.map((l) => ({
        from: identity(l.from),
        to: identity(l.to),
      })),
    );
    ctx.font = labelFont;
    const styles = source.relationships ?? {};
    for (const [link, route] of routeRelationships(relationships)) {
      const from = byKey.get(identity(link.from)),
        to = byKey.get(identity(link.to));
      if (!from || !to) continue;
      this.#adjacent.get(identity(link.from))!.add(identity(link.to));
      this.#adjacent.get(identity(link.to))!.add(identity(link.from));
      const config = Object.hasOwn(styles, link.key.type)
        ? styles[link.key.type]
        : undefined;
      const description = describeRelationship(link, config ?? {});
      let width: number | undefined;
      this.#project.push(() =>
        measureRelationship(
          description,
          from,
          to,
          config ?? {},
          (text) => (width ??= ctx.measureText(text).width),
          route,
        ),
      );
    }
    this.reposition();
  }
  has(key: GraphKey) {
    return this.#byKey.has(identity(key));
  }
  reposition() {
    for (const move of this.#positions) move();
    this.#routes();
  }
  placements(keys: readonly GraphKey[]) {
    const cards: Placement[] = [];
    for (const key of keys) {
      const node = this.#byKey.get(identity(key));
      if (node)
        cards.push({
          key,
          x: node.center.x,
          y: node.center.y,
          pinned: node.pinned,
        });
    }
    return cards;
  }
  place(cards: Placement[]) {
    for (const card of cards) {
      const node = this.#byKey.get(identity(card.key));
      if (!node) continue;
      node.center = { x: card.x, y: card.y };
      node.pinned = card.pinned;
    }
    this.#routes();
  }
  #routes() {
    this.lines.length = 0;
    for (const project of this.#project) {
      const line = project();
      if (line) this.lines.push(line);
    }
  }
  relationshipAt(point: Point, zoom: number) {
    if (this.hit(point)) return;
    for (let i = this.lines.length - 1; i >= 0; i--)
      if (hitsLabel(this.lines[i]!, point)) return this.lines[i]!.description;
    for (let i = this.lines.length - 1; i >= 0; i--)
      if (hitsPath(this.lines[i]!, point, zoom))
        return this.lines[i]!.description;
  }
  hit(point: Point) {
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const { center, model } = this.nodes[i]!;
      const dx = Math.max(
        0,
        Math.abs(point.x - center.x) - model.width / 2 + cardRadius,
      );
      const dy = Math.max(
        0,
        Math.abs(point.y - center.y) - model.height / 2 + cardRadius,
      );
      if (dx * dx + dy * dy <= cardRadius * cardRadius) return model.card;
    }
  }
  intersecting(a: Point, b: Point) {
    return this.nodes
      .filter(
        ({ center, model }) =>
          center.x + model.width / 2 >= Math.min(a.x, b.x) &&
          center.x - model.width / 2 <= Math.max(a.x, b.x) &&
          center.y + model.height / 2 >= Math.min(a.y, b.y) &&
          center.y - model.height / 2 <= Math.max(a.y, b.y),
      )
      .map(({ model }) => model.card.key);
  }
  draw(
    ctx: CanvasRenderingContext2D,
    view: Viewport,
    light: boolean,
    selected: ReadonlySet<string>,
    pointer?: Point,
    motion?: GraphMotion,
  ) {
    const card = pointer && this.hit(view.screenToWorld(pointer));
    const focus = card && identity(card.key);
    const near = focus && this.#adjacent.get(focus);
    if (motion?.lines.size)
      drawRelationships(
        ctx,
        [...motion.lines.values()],
        view,
        light,
        focus,
        motion,
      );
    drawRelationships(ctx, this.lines, view, light, focus, motion);
    ctx.save();
    if (motion)
      for (const [id, { model, center }] of motion.cards) {
        if (!view.intersects(center, model)) continue;
        ctx.globalAlpha = motion.opacity(id);
        drawCard(ctx, model, center, light);
      }
    for (const { model, center, pinned } of this.nodes) {
      if (!view.intersects(center, model)) continue;
      const id = identity(model.card.key);
      const alpha = motion?.opacity(id) ?? 1;
      ctx.globalAlpha = alpha * (near && !near.has(id) ? 0.28 : 1);
      drawCard(ctx, model, center, light);
      if (selected.has(id) || id === focus) {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = light ? "#08765e" : "#69e0c3";
        ctx.lineWidth = (selected.has(id) ? 3 : 1.5) / view.zoom;
        const pad = 3 / view.zoom;
        ctx.beginPath();
        ctx.roundRect(
          center.x - model.width / 2 - pad,
          center.y - model.height / 2 - pad,
          model.width + 2 * pad,
          model.height + 2 * pad,
          cardRadius + pad,
        );
        ctx.stroke();
      }
      if (pinned) {
        ctx.save();
        ctx.translate(
          center.x + model.width / 2 - 9,
          center.y - model.height / 2 + 8,
        );
        const scale = Math.min(1.7, 1 / view.zoom);
        ctx.scale(scale, scale);
        ctx.fillStyle = light ? "#08765e" : "#69e0c3";
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = light ? "#fff" : "#101317";
        ctx.lineWidth = 1.6;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-3, -6);
        ctx.lineTo(3, -6);
        ctx.lineTo(3, -2);
        ctx.lineTo(5, 1);
        ctx.lineTo(-5, 1);
        ctx.lineTo(-3, -2);
        ctx.closePath();
        ctx.moveTo(0, 1);
        ctx.lineTo(0, 6);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }
}
