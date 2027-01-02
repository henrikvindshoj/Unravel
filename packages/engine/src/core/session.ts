import type { WorkspaceSnapshot } from "../workspace.js";
import { CommandHistory, type HistoryOptions } from "./history.js";
import {
  apply,
  replay,
  reverse,
  summarize,
  type Delta,
  type GraphEdit,
  type LayoutCommand,
  type Placement,
} from "./edits.js";
import {
  GraphStore,
  identity,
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
  | "batch"
  | "select";

export interface GraphEvents {
  layoutChanged: { cards: Placement[]; undo: boolean };
  historyChanged: {
    canUndo: boolean;
    canRedo: boolean;
    bytes: number;
    oversized: boolean;
  };
  graphChanged: {
    restoredLayout?: Placement[];
    replayed?: true;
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
  readonly #history: CommandHistory<
    { changes: Delta[]; layout?: Placement[] } | LayoutCommand
  >;
  constructor(
    options?: HistoryOptions,
    private readonly captureLayout?: () => Placement[] | undefined,
    private readonly onReplay?: (
      token: object,
      direction: "undo" | "redo",
    ) => void,
    initial?: WorkspaceSnapshot,
  ) {
    this.#history = new CommandHistory(options);
    if (initial) {
      // Seed the detached store directly. Loading is not a user command.
      for (const { key, record, x, y, pinned } of initial.entities) {
        this.#store.upsertEntity({ key, record });
        this.#placements.set(
          identity(key),
          structuredClone({ key, x, y, pinned }),
        );
      }
      for (const link of initial.relationships)
        this.#store.upsertRelationship(link);
    }
  }
  #store = new GraphStore();
  #selected: GraphKey[] = [];
  #transaction = 0;
  #disposed = false;
  readonly #listeners: Subscriptions = {
    layoutChanged: new Set(),
    historyChanged: new Set(),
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

  get history() {
    return this.#history.state;
  }

  markClean() {
    this.#active();
    this.#history.markClean();
  }
  get dirty() {
    return this.#history.dirty;
  }

  clearHistory() {
    this.#active();
    this.#history.clear();
    this.#emit("historyChanged", { ...this.history, oversized: false });
  }

  // Only parents with a live batch need a revision token. Undoing a removal
  // creates a new revision even when the restored record is identical.
  readonly #revisions = new Map<string, AbortController>();
  entityLifetime(key: GraphKey) {
    this.#active();
    if (!this.#store.getEntity(key))
      throw new RangeError("Missing request parent.");
    const id = identity(key);
    let revision = this.#revisions.get(id);
    if (!revision) {
      revision = new AbortController();
      this.#revisions.set(id, revision);
    }
    return revision.signal;
  }

  #publish(
    changes: Delta[],
    oversized = false,
    restoredLayout?: Placement[],
    replaying = false,
  ) {
    const retired: AbortController[] = [];
    for (const { before, after, placement } of changes) {
      if (before && !("from" in before)) {
        const id = identity(before.key);
        const previous = this.#revisions.get(id);
        if (previous) {
          this.#revisions.delete(id);
          retired.push(previous);
        }
      }
      if (before && !after && !("from" in before))
        this.#placements.delete(
          JSON.stringify([before.key.type, before.key.id]),
        );
      if (after && placement)
        this.#placements.set(
          JSON.stringify([after.key.type, after.key.id]),
          placement,
        );
    }
    const transactionId = ++this.#transaction;
    const event: GraphEvents["graphChanged"] = {
      transactionId,
      ...(replaying ? { replayed: true } : {}),
      ...(restoredLayout ? { restoredLayout } : {}),
      added: [],
      changed: [],
      removed: [],
    };
    const discovered: Relationship[] = [];
    const inserted = new Set<string>();
    for (const { before, after } of summarize(changes)) {
      if (!before && !after) continue;
      const item = after ?? before!;
      const key = "from" in item ? linkKey(item) : item.key;
      if (!after) event.removed.push(key);
      else if (before) event.changed.push(key);
      else {
        event.added.push(key);
        if ("from" in after) {
          if (!replaying) discovered.push(after);
        } else inserted.add(identity(after.key));
      }
    }
    // Report removed vertices before their incident links.
    event.removed.sort((a, b) => Number("from" in a) - Number("from" in b));
    this.#emit("graphChanged", event);
    for (const relationship of discovered) {
      if (
        inserted.has(identity(relationship.from)) ||
        inserted.has(identity(relationship.to))
      )
        continue;
      this.#emit("relationshipDiscovered", { transactionId, relationship });
    }
    if (event.removed.length)
      this.#setSelection(
        this.#selected.filter((k) => this.#store.getEntity(k)),
      );
    this.#emit("historyChanged", { ...this.history, oversized });
    for (const revision of retired) revision.abort();
  }

  readonly #placements = new Map<string, Placement>();
  placement(key: GraphKey) {
    return structuredClone(
      this.#placements.get(JSON.stringify([key.type, key.id])),
    );
  }
  #place(cards: Placement[], undo: boolean, oversized = false) {
    for (const card of cards)
      this.#placements.set(
        JSON.stringify([card.key.type, card.key.id]),
        structuredClone(card),
      );
    this.#emit("layoutChanged", { cards, undo });
    this.#emit("historyChanged", { ...this.history, oversized });
  }
  commitLayout(command: LayoutCommand) {
    this.#active();
    if (!command.after.length) return;
    for (const card of command.after)
      if (!this.#store.getEntity(card.key)) return;
    this.#place(command.after, false, this.#history.push(command));
  }

  get historyToken() {
    return this.#history.token;
  }
  #step(direction: "undo" | "redo") {
    this.#active();
    const previous = this.#history.token;
    const command = this.#history.step(direction);
    if (!command) return false;
    if (!("changes" in command)) {
      this.#place(
        command[direction === "undo" ? "before" : "after"],
        direction === "undo",
      );
      return true;
    }
    const changes =
      direction === "undo" ? reverse(command.changes) : command.changes;
    replay(this.#store, changes);
    this.onReplay?.(
      (direction === "undo" ? previous : this.#history.token)!,
      direction,
    );
    this.#publish(
      changes,
      false,
      direction === "undo" ? command.layout : undefined,
      true,
    );
    return true;
  }
  undo() {
    return this.#step("undo");
  }
  redo() {
    return this.#step("redo");
  }

  get revision() {
    return this.#transaction;
  }
  commitRefresh(edits: readonly GraphEdit[]) {
    this.#active();
    this.#commit(edits, true);
  }
  #commit(edits: readonly GraphEdit[], requireUndo = false) {
    const changes: Delta[] = [];
    let first: ReturnType<typeof apply>;
    let oversized = false;
    try {
      for (const [i, edit] of edits.entries()) {
        const previous = apply(this.#store, changes, edit);
        if (!i) first = previous;
      }
      for (const delta of changes) {
        if (!delta.after && delta.before && !("from" in delta.before)) {
          const placement = this.placement(delta.before.key);
          if (placement) delta.placement = placement;
        }
      }
      if (changes.length) {
        // Surviving neighbours can also move as the remaining graph settles.
        const removed = changes.some(
          (d) => !d.after && d.before && !("from" in d.before),
        );
        const layout = removed ? this.captureLayout?.() : undefined;
        oversized = this.#history.push(
          layout ? { changes, layout } : { changes },
          requireUndo,
        );
      }
    } catch (error) {
      replay(this.#store, reverse(changes));
      throw error;
    }
    if (changes.length) this.#publish(changes, oversized);
    return first;
  }

  /** Keep the session and its history. Refuse a clear that cannot be undone. */
  clearCanvas() {
    const keys = this.entityKeys();
    if (!keys.length) return false;
    this.#commit(
      keys.map((key) => ({ operation: "removeEntity", key })),
      true,
    );
    return true;
  }

  removeSelected() {
    this.#active();
    if (!this.#selected.length) return false;
    this.batch(
      this.#selected.map((key) => ({ operation: "removeEntity", key })),
    );
    return true;
  }

  batch(edits: readonly GraphEdit[]) {
    this.#run("batch", () => this.#commit(edits));
  }

  getEntity(key: GraphKey) {
    this.#active();
    return this.#store.getEntity(key);
  }

  getRelationship(key: RelationshipKey) {
    this.#active();
    return this.#store.getRelationship(key);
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
    return this.#run(
      "upsertEntity",
      () =>
        this.#commit([{ operation: "upsertEntity", entity }]) as
          Entity | undefined,
    );
  }

  upsertRelationship(relationship: Relationship) {
    return this.#run(
      "upsertRelationship",
      () =>
        this.#commit([{ operation: "upsertRelationship", relationship }]) as
          Relationship | undefined,
    );
  }

  removeRelationship(key: RelationshipKey) {
    return this.#run(
      "removeRelationship",
      () =>
        this.#commit([{ operation: "removeRelationship", key }]) as
          Relationship | undefined,
    );
  }

  removeEntity(key: GraphKey) {
    return this.#run(
      "removeEntity",
      () =>
        this.#commit([{ operation: "removeEntity", key }]) as ReturnType<
          GraphStore["removeEntity"]
        >,
    );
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
    this.#history.clear();
    this.#placements.clear();
    for (const revision of this.#revisions.values()) revision.abort();
    this.#revisions.clear();
    this.#selected = [];
    this.#store = new GraphStore();
  }
}
