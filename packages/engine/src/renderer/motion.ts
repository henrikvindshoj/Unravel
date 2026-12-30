import {
  identity,
  linkIdentity,
  type RelationshipKey,
  type GraphKey,
} from "../core/graph.js";
import type { GraphEvents } from "../core/session.js";
import type { CardScene } from "./scene.js";
import type { Line } from "./relationship.js";

const fadeIn = 240,
  fadeOut = 180,
  emphasis = 1250;
type Node = CardScene["nodes"][number];
type Transition = {
  start: number;
  from: number;
  leaving: boolean;
  highlight: boolean;
};
const keyOf = (key: GraphKey | RelationshipKey) =>
  "from" in key ? linkIdentity(key) : identity(key);

// Exiting geometry is paint-only. It never participates in layout, picking or fit.
export class GraphMotion {
  readonly #changes = new Map<string, Transition>();
  readonly cards: Map<string, Node> = new Map();
  readonly lines = new Map<string, Line>();
  #now = 0;
  clear() {
    this.#changes.clear();
    this.cards.clear();
    this.lines.clear();
  }
  change(
    { added, removed }: GraphEvents["graphChanged"],
    scene: CardScene,
    now: number,
  ) {
    this.#now = now;
    for (const key of added) {
      const id = keyOf(key);
      const from = this.#changes.has(id) ? this.opacity(id) : 0;
      this.cards.delete(id);
      this.lines.delete(id);
      this.#changes.set(id, {
        start: now,
        from,
        leaving: false,
        highlight: false,
      });
    }
    if (!removed.length) return;
    const gone = new Set(removed.map(keyOf));
    for (const node of scene.nodes) {
      const id = identity(node.model.card.key);
      if (gone.has(id))
        this.cards.set(id, { ...node, center: { ...node.center } });
    }
    for (const line of scene.lines) {
      const id = linkIdentity(line.description);
      if (gone.has(id)) this.lines.set(id, line);
    }
    for (const id of gone) {
      const from = this.opacity(id);
      if (this.cards.has(id) || this.lines.has(id))
        this.#changes.set(id, {
          start: now,
          from,
          leaving: true,
          highlight: false,
        });
      else this.#changes.delete(id);
    }
  }
  discover(key: RelationshipKey, scene: CardScene) {
    const entry = this.#changes.get(linkIdentity(key));
    if (entry && !entry.leaving && scene.has(key.from) && scene.has(key.to))
      entry.highlight = true;
  }
  advance(now: number) {
    this.#now = now;
    for (const [id, entry] of this.#changes) {
      const duration = entry.leaving
        ? fadeOut
        : entry.highlight
          ? emphasis
          : fadeIn;
      if (now - entry.start < duration) continue;
      this.#changes.delete(id);
      this.cards.delete(id);
      this.lines.delete(id);
    }
    return this.#changes.size > 0;
  }
  opacity(id: string) {
    const entry = this.#changes.get(id);
    if (!entry) return 1;
    const elapsed = this.#now - entry.start;
    if (entry.leaving)
      return entry.from * Math.max(0, 1 - elapsed / fadeOut) ** 2;
    return 1 - (1 - entry.from) * Math.max(0, 1 - elapsed / fadeIn) ** 3;
  }
  strength(id: string) {
    const entry = this.#changes.get(id);
    if (!entry?.highlight) return 0;
    const t = (this.#now - entry.start) / emphasis;
    return Math.min(1, t * 6, (1 - t) * 2);
  }
}
