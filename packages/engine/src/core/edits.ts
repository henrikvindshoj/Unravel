import {
  insertionOrder,
  type GraphStore,
  type Entity,
  type GraphKey,
  type Relationship,
  type RelationshipKey,
} from "./graph.js";

export type GraphEdit =
  | { operation: "upsertEntity"; entity: Entity }
  | { operation: "upsertRelationship"; relationship: Relationship }
  | { operation: "removeEntity"; key: GraphKey }
  | { operation: "removeRelationship"; key: RelationshipKey };

export interface Placement {
  key: GraphKey;
  x: number;
  y: number;
  pinned: boolean;
}
export interface LayoutCommand {
  before: Placement[];
  after: Placement[];
}

type Item = Entity | Relationship;
export interface Delta {
  before: Item | null;
  after: Item | null;
  index?: number;
  placement?: Placement;
}

export function apply(store: GraphStore, changes: Delta[], edit: GraphEdit) {
  switch (edit.operation) {
    case "upsertEntity": {
      const previous = store.upsertEntity(edit.entity);
      changes.push({
        before: previous ?? null,
        after: edit.entity,
        index: store[insertionOrder](edit.entity.key),
      });
      return previous;
    }
    case "upsertRelationship": {
      const previous = store.upsertRelationship(edit.relationship);
      changes.push({
        before: previous ?? null,
        after: edit.relationship,
        index: store[insertionOrder](edit.relationship),
      });
      return previous;
    }
    case "removeRelationship": {
      const index = store[insertionOrder](edit.key);
      const previous = store.removeRelationship(edit.key);
      if (previous) changes.push({ before: previous, after: null, index });
      return previous;
    }
    case "removeEntity": {
      const index = store[insertionOrder](edit.key);
      const links = store.incidentRelationships(edit.key).map((link) => ({
        before: link,
        after: null,
        index: store[insertionOrder](link),
      }));
      const previous = store.removeEntity(edit.key);
      if (previous) {
        // Restore the vertex before its edges, then restore edge ordinals.
        changes.push(...links, {
          before: previous.entity,
          after: null,
          index,
        });
      }
      return previous;
    }
    default:
      throw new TypeError("Unknown graph edit");
  }
}

export function reverse(changes: Delta[]): Delta[] {
  return changes
    .slice()
    .reverse()
    .map((delta) => ({ ...delta, before: delta.after, after: delta.before }));
}

export function replay(store: GraphStore, changes: Delta[]) {
  for (const { before, after, index } of changes) {
    if (after) {
      if ("from" in after) store.upsertRelationship(after);
      else store.upsertEntity(after);
      if (index !== undefined)
        store[insertionOrder]("from" in after ? after : after.key, index);
    } else if (before) {
      if ("from" in before) store.removeRelationship(before);
      else store.removeEntity(before.key);
    }
  }
}

// Several writes to a key in one transaction produce a single public change.
export function summarize(changes: Delta[]) {
  const net = new Map<string, Delta>();
  for (const change of changes) {
    const item = change.after ?? change.before!;
    const keys = "from" in item ? [item.key, item.from, item.to] : [item.key];
    const id = JSON.stringify(keys.map((k) => [k.type, k.id]));
    const existing = net.get(id);
    if (existing) existing.after = change.after;
    else net.set(id, { ...change });
  }
  return [...net.values()];
}
