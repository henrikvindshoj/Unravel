import { identity, routeRelationships } from "./routes.js";
import {
  measureRelationship,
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
  position?: (key: GraphKey, index: number) => Point;
}
export interface SceneSource extends CardOptions {
  read: () => { entities: Entity[]; relationships: Relationship[] };
}
interface Node {
  center: Point;
  model: MeasuredCard;
}

export class CardScene {
  readonly nodes: Node[] = [];
  readonly lines: Line[] = [];
  constructor(ctx: CanvasRenderingContext2D, source: SceneSource) {
    const { entities, relationships } = source.read();
    const byKey = new Map<string, Node>();
    const columns = Math.ceil(Math.sqrt(entities.length));
    entities.forEach((entity, i) => {
      const { key } = entity;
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
      const node = { center, model };
      byKey.set(identity(key), node);
      this.nodes.push(node);
    });
    ctx.font = labelFont;
    const styles = source.relationships ?? {};
    for (const [link, route] of routeRelationships(relationships)) {
      const from = byKey.get(identity(link.from)),
        to = byKey.get(identity(link.to));
      if (!from || !to) continue;
      const config = Object.hasOwn(styles, link.key.type)
        ? styles[link.key.type]
        : undefined;
      const line = measureRelationship(
        link,
        from,
        to,
        config ?? {},
        (text) => ctx.measureText(text).width,
        route,
      );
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
  draw(ctx: CanvasRenderingContext2D, view: Viewport, light: boolean) {
    drawRelationships(ctx, this.lines, light);
    for (const { model, center } of this.nodes)
      if (view.intersects(center, model)) drawCard(ctx, model, center, light);
  }
}
