import {
  GraphStore,
  type GraphKey,
  type Entity,
  type Relationship,
  type RelationshipKey,
} from "./graph.js";

type ChangeKey = GraphKey | RelationshipKey;
type Operation =
  | "upsertEntity"
  | "upsertRelationship"
  | "removeEntity"
  | "removeRelationship"
  | "select";

export interface GraphEvents {
  graphChanged: {
    transactionId: number;
    added: ChangeKey[];
    changed: ChangeKey[];
    removed: ChangeKey[];
  };
  entitySelected: { keys: GraphKey[]; primary: GraphKey | null };
  relationshipDiscovered: { transactionId: number; relationship: Relationship };
  graphError: {
    operation: Operation | "listener";
    category: "missing-entity" | "invalid-input" | "listener-failed";
  };
}

type EventName = keyof GraphEvents;
type Listener<K extends EventName> = (payload: GraphEvents[K]) => void;
type Subscriptions = { [K in EventName]: Set<Listener<K>> };

function same(a: GraphKey, b: GraphKey) {
  return a.type === b.type && a.id === b.id;
}
function linkKey({ key, from, to }: RelationshipKey): RelationshipKey {
  return { key, from, to };
}

/** One mounted engine owns one session. Mutations commit before delivery. */
export class GraphSession {
  #store = new GraphStore();
  #selected: GraphKey[] = [];
  #transaction = 0;
  #disposed = false;
  readonly #listeners: Subscriptions = {
    graphChanged: new Set(),
    entitySelected: new Set(),
    relationshipDiscovered: new Set(),
    graphError: new Set(),
  };

  #active() {
    if (this.#disposed) throw new Error("Graph session is disposed");
  }

  on<K extends EventName>(name: K, callback: Listener<K>): () => void {
    this.#active();
    const listeners: Set<Listener<K>> = this.#listeners[name];
    // Separate subscriptions even when the same callback is reused.
    const listener: Listener<K> = (payload) => callback(payload);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  #emit<K extends EventName>(name: K, payload: GraphEvents[K]) {
    const listeners: Set<Listener<K>> = this.#listeners[name];
    if (!listeners.size) return;
    const pending = [...listeners];
    const data = structuredClone(payload);
    const failed = () => {
      if (name !== "graphError" && !this.#disposed)
        this.#emit("graphError", {
          operation: "listener",
          category: "listener-failed",
        });
    };
    queueMicrotask(() => {
      for (const listener of pending) {
        if (!listeners.has(listener)) continue;
        try {
          Promise.resolve(listener(structuredClone(data))).catch(failed);
        } catch {
          failed();
        }
      }
    });
  }

  #run<T>(operation: Operation, fn: () => T): T {
    this.#active();
    try {
      return fn();
    } catch (error) {
      this.#emit("graphError", {
        operation,
        category:
          error instanceof RangeError ? "missing-entity" : "invalid-input",
      });
      throw error;
    }
  }

  #change(kind: "added" | "changed" | "removed", keys: ChangeKey[]) {
    const transactionId = ++this.#transaction;
    this.#emit("graphChanged", {
      transactionId,
      added: [],
      changed: [],
      removed: [],
      [kind]: keys,
    });
    return transactionId;
  }

  entityKeys() {
    this.#active();
    return this.#store.entityKeys();
  }

  snapshot() {
    this.#active();
    return this.#store.snapshot();
  }

  upsertEntity(entity: Entity) {
    return this.#run("upsertEntity", () => {
      const previous = this.#store.upsertEntity(entity);
      this.#change(previous ? "changed" : "added", [entity.key]);
      return previous;
    });
  }

  upsertRelationship(link: Relationship) {
    return this.#run("upsertRelationship", () => {
      const previous = this.#store.upsertRelationship(link);
      const transactionId = this.#change(previous ? "changed" : "added", [
        linkKey(link),
      ]);
      if (!previous)
        this.#emit("relationshipDiscovered", {
          transactionId,
          relationship: link,
        });
      return previous;
    });
  }

  removeRelationship(key: RelationshipKey) {
    return this.#run("removeRelationship", () => {
      const removed = this.#store.removeRelationship(key);
      if (removed) this.#change("removed", [linkKey(removed)]);
      return removed;
    });
  }

  removeEntity(key: GraphKey) {
    return this.#run("removeEntity", () => {
      const removed = this.#store.removeEntity(key);
      if (removed) {
        this.#change("removed", [
          removed.entity.key,
          ...removed.relationships.map(linkKey),
        ]);
        this.#setSelection(this.#selected.filter((k) => !same(k, key)));
      }
      return removed;
    });
  }

  selection() {
    return structuredClone(this.#selected);
  }

  select(keys: readonly GraphKey[]) {
    this.#run("select", () => {
      const unique = new Map<string, GraphKey>();
      for (const key of keys) {
        const entity = this.#store.getEntity(key);
        if (!entity) throw new RangeError("Cannot select a missing entity");
        unique.set(JSON.stringify([key.type, key.id]), entity.key);
      }
      this.#setSelection([...unique.values()]);
    });
  }

  #setSelection(keys: GraphKey[]) {
    if (
      keys.length === this.#selected.length &&
      keys.every((k, i) => same(k, this.#selected[i]!))
    )
      return;
    this.#selected = keys;
    this.#emit("entitySelected", { keys, primary: keys.at(-1) ?? null });
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    for (const listeners of Object.values(this.#listeners)) listeners.clear();
    this.#selected = [];
    this.#store = new GraphStore();
  }
}
