import type { Entity, GraphKey, Relationship } from "../core/graph.js";
import {
  describeCard,
  drawCard,
  measureCard,
  type CardConfig,
  type MeasuredCard,
} from "./card.js";
import type { Point, Viewport } from "./viewport.js";

export interface CardOptions {
  cards: Readonly<Record<string, CardConfig>>;
  position?: (key: GraphKey, index: number) => Point;
}
export interface SceneSource extends CardOptions {
  read: () => { entities: Entity[]; relationships: Relationship[] };
}
const identity = ({ type, id }: GraphKey) => JSON.stringify([type, id]);
interface Node {
  center: Point;
  model: MeasuredCard;
}

export class CardScene {
  readonly nodes: Node[] = [];
  readonly lines: { from: Point; to: Point }[] = [];
  constructor(ctx: CanvasRenderingContext2D, source: SceneSource) {
    const { entities, relationships } = source.read();
    const centers = new Map<string, Point>();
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
      centers.set(identity(key), center);
      this.nodes.push({ center, model });
    });
    for (const link of relationships) {
      const from = centers.get(identity(link.from)),
        to = centers.get(identity(link.to));
      if (from && to) this.lines.push({ from, to });
    }
  }
  hit(point: Point) {
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const { center, model } = this.nodes[i]!;
      if (
        Math.abs(point.x - center.x) <= model.width / 2 &&
        Math.abs(point.y - center.y) <= model.height / 2
      )
        return model.card;
    }
  }
  draw(ctx: CanvasRenderingContext2D, view: Viewport, light: boolean) {
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = light ? "#91a7b6" : "#576b7e";
    ctx.beginPath();
    for (const { from, to } of this.lines) {
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
    }
    ctx.stroke();
    for (const { model, center } of this.nodes)
      if (view.intersects(center, model)) drawCard(ctx, model, center, light);
  }
}
