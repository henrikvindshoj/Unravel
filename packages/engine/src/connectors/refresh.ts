import { normalizeResults } from "../configuration/mapping.js";
import type { Configuration } from "../configuration/references.js";
import type { GraphEdit } from "../core/edits.js";
import {
  identity,
  linkIdentity,
  type GraphKey,
  type RelationshipKey,
  type Entity,
  type Relationship,
} from "../core/graph.js";
import type { GraphSession } from "../core/session.js";
import type { Unravel } from "../index.js";
import { RequestFailure } from "./recovery.js";

export type RefreshTarget = GraphKey | RelationshipKey;
export interface RefreshResult {
  target: RefreshTarget;
  status: "updated" | "unchanged" | "skipped" | "missing" | "failed";
}
export interface RefreshOptions {
  signal?: AbortSignal;
  onProgress?: (finished: number, total: number) => void;
}

export async function refreshRecords(
  engine: Unravel,
  graph: GraphSession,
  config: Configuration,
  target: RefreshTarget | undefined,
  lifetime: AbortSignal,
  progress: RefreshOptions["onProgress"],
) {
  const pending = new AbortController();
  const signal = AbortSignal.any([lifetime, pending.signal]);
  signal.throwIfAborted();
  const revision = graph.revision;
  function records(): (Entity | Relationship)[] {
    if (target) {
      const item =
        "from" in target
          ? graph.getRelationship(target)
          : graph.getEntity(target);
      if (!item) throw new Error("Record is no longer on the canvas.");
      return [item];
    }
    const { entities, relationships } = graph.snapshot();
    return [...entities, ...relationships];
  }
  const items = records();
  const edits = new Map<number, GraphEdit>();
  const results: RefreshResult[] = [];
  let next = 0,
    finished = 0;
  function check() {
    signal.throwIfAborted();
    if (revision !== graph.revision)
      throw new Error("Graph changed during refresh.");
  }
  async function load(
    item: Entity | Relationship,
    i: number,
  ): Promise<RefreshResult["status"]> {
    const link = "from" in item;
    const mapping = (link ? config.relationships : config.entities)[
      item.key.type
    ]?.refresh;
    if (!mapping) return "skipped";
    const { map, ...request } = mapping;
    try {
      const batch = engine.createResultBatch(
        config.apis[request.api]!.connector ?? "rest",
        { ...request, variables: item.record },
        { signal, ...(link ? {} : { parent: item.key }) },
      );
      const page = await batch.loadMore();
      if (page.hasMore || page.rows.length > 1) return "failed";
      if (!page.rows.length) return "missing";
      const normalized = normalizeResults(
        config,
        map,
        page.rows,
        link ? undefined : item.key,
      );
      // A response may describe other records. Only replace the requested identity.
      const match = link
        ? normalized.relationships.find(
            (r) => linkIdentity(r) === linkIdentity(item),
          )
        : normalized.entities.find(
            (e) => identity(e.key) === identity(item.key),
          );
      if (!match) return "failed";
      if (JSON.stringify(match.record) === JSON.stringify(item.record))
        return "unchanged";
      edits.set(
        i,
        link
          ? {
              operation: "upsertRelationship",
              relationship: { ...item, record: match.record },
            }
          : {
              operation: "upsertEntity",
              entity: { key: item.key, record: match.record },
            },
      );
      return "updated";
    } catch (error) {
      if (
        error instanceof RequestFailure &&
        (error.status === 404 || error.status === 410)
      )
        return "missing";
      return "failed";
    }
  }
  async function worker() {
    while (next < items.length) {
      check();
      const i = next++,
        item = items[i]!;
      const status = await load(item, i);
      check();
      results[i] = {
        target:
          "from" in item
            ? { key: item.key, from: item.from, to: item.to }
            : item.key,
        status,
      };
      progress?.(++finished, items.length);
    }
  }
  try {
    await Promise.all(
      Array.from({ length: Math.min(items.length, 4) }, worker),
    );
  } catch (error) {
    pending.abort();
    throw error;
  }
  check();
  if (edits.size)
    graph.commitRefresh(items.flatMap((_, i) => edits.get(i) ?? []));
  return results;
}
