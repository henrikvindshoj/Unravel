import type {
  Unravel,
  Entity,
  GraphKey,
  CardDescription,
  RelationshipDescription,
  Point,
} from "./index.js";

export type Inspection =
  (CardDescription & { source?: Entity }) | RelationshipDescription;
export interface ContextRequest {
  card: CardDescription;
  selection: GraphKey[];
  clientPoint: Point;
}
interface Requests {
  search: { query: string };
  contextMenu: ContextRequest;
  details: { target: Inspection; origin: "canvas" | "search" | "menu" };
}
type Slot = keyof Requests;
export type UIAdapters = {
  [K in Slot]?: (
    request: Requests[K] & { engine: Unravel; signal: AbortSignal },
  ) => void;
};

/** One independent lifetime per presentation slot. No UI or network defaults. */
export class Presentation {
  readonly #handlers: UIAdapters;
  readonly #active = new Map<Slot, AbortController>();
  constructor(
    private readonly engine: Unravel,
    private readonly lifetime: AbortSignal,
    adapters: UIAdapters = {},
  ) {
    this.#handlers = { ...adapters };
    lifetime.addEventListener(
      "abort",
      () => {
        for (const slot of this.#active.keys()) this.close(slot);
        for (const slot of Object.keys(this.#handlers) as Slot[])
          delete this.#handlers[slot];
      },
      { once: true },
    );
  }
  replace<K extends Slot>(slot: K, handler: UIAdapters[K]) {
    this.lifetime.throwIfAborted();
    this.close(slot);
    if (handler) this.#handlers[slot] = handler;
    else delete this.#handlers[slot];
  }
  close(slot: Slot) {
    const previous = this.#active.get(slot);
    this.#active.delete(slot);
    previous?.abort();
  }
  #open<K extends Slot>(slot: K, request: Requests[K]) {
    this.lifetime.throwIfAborted();
    const handler = this.#handlers[slot];
    if (!handler) return false;
    this.close(slot);
    const controller = new AbortController();
    this.#active.set(slot, controller);
    handler({
      ...structuredClone(request),
      engine: this.engine,
      signal: controller.signal,
    });
    return true;
  }
  search(query = "") {
    return this.#open("search", { query });
  }
  details(
    target: Inspection,
    origin: Requests["details"]["origin"] = "canvas",
  ) {
    return this.#open("details", { target, origin });
  }
  contextMenu(card: CardDescription, clientPoint: Point) {
    this.lifetime.throwIfAborted();
    if (!this.#handlers.contextMenu || !this.engine.graph.getEntity(card.key))
      return false;
    const graph = this.engine.graph;
    if (
      !graph
        .selection()
        .some((k) => k.type === card.key.type && k.id === card.key.id)
    )
      graph.select([card.key]);
    return this.#open("contextMenu", {
      card,
      clientPoint,
      selection: graph.selection(),
    });
  }
}
