import { normalizeResults } from "../configuration/mapping.js";
import type { Configuration } from "../configuration/references.js";
import {
  identity,
  linkIdentity,
  type Entity,
  type Relationship,
} from "../core/graph.js";
import type { GraphEdit } from "../core/edits.js";
import type { Unravel } from "../index.js";
import { RequestFailure } from "./recovery.js";

export type SearchResult = ReturnType<typeof normalizeResults>;

// Each source owns its cursor. A malformed page must be retryable at the same position.
export function searchSources(
  engine: Unravel,
  config: Configuration,
  query: string,
  type: string,
  signal: AbortSignal,
) {
  if (!query.trim()) return [];
  return config.search.flatMap(({ map, label, ...request }, index) => {
    const types = [
      ...new Set(Object.values(map.entities).map((alias) => alias.type)),
    ];
    if (type && !types.includes(type)) return [];
    const name =
      label ??
      request.api +
        " · " +
        types.map((t) => config.entities[t]!.label).join(", ");
    const connector = config.apis[request.api]!.connector ?? "rest";
    const create = () =>
      engine.createResultBatch(
        connector,
        { ...request, variables: { query: query.trim() } },
        {
          signal,
          validateRows(rows) {
            try {
              normalizeResults(config, map, rows);
              return true;
            } catch {
              return false;
            }
          },
        },
      );
    let batch: ReturnType<typeof create> | undefined;
    return [
      {
        index,
        name,
        cancel: () => batch?.cancel(),
        async load() {
          batch ??= create();
          const page = await batch.loadMore();
          signal.throwIfAborted();
          try {
            const results = page.rows.map((row) =>
              normalizeResults(config, map, [row]),
            );
            return { results, hasMore: page.hasMore, total: page.total };
          } catch {
            throw new RequestFailure("malformed");
          }
        },
      },
    ];
  });
}

// Retain complete mapped rows (including multi-alias links), deduplicating by typed identity.
export async function addSearchResults(
  engine: Unravel,
  config: Configuration,
  results: readonly SearchResult[],
  signal: AbortSignal,
) {
  const prepared = await prepareResults(engine, config, results, signal);
  signal.throwIfAborted();
  return commitResults(engine, [prepared]);
}

function combine(results: readonly SearchResult[]) {
  const entities = new Map<string, Entity>();
  const links = new Map<string, Relationship>();
  for (const result of results) {
    for (const entity of result.entities)
      entities.set(identity(entity.key), entity);
    for (const link of result.relationships)
      links.set(linkIdentity(link), link);
  }
  return {
    entities: [...entities.values()],
    relationships: [...links.values()],
  };
}

export async function prepareResults(
  engine: Unravel,
  config: Configuration,
  results: readonly SearchResult[],
  signal: AbortSignal,
  serial = false,
) {
  const { entities, relationships } = combine(results);
  const project = async (entity: Entity) => {
    signal.throwIfAborted();
    try {
      return (
        (await engine.loadEntityDetails(config, entity, "add", { signal })) ??
        entity
      );
    } catch (error) {
      if (
        signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError")
      )
        throw error;
      return entity;
    }
  };
  // Each bulk worker has one request slot, including supplemental details.
  if (serial) {
    const additions: Entity[] = [];
    for (const entity of entities) additions.push(await project(entity));
    return { entities: additions, relationships };
  }
  return { entities: await Promise.all(entities.map(project)), relationships };
}

// Compare against visible records at commit time after all requests have settled.
export function additionEdits(
  engine: Unravel,
  results: readonly SearchResult[],
) {
  const { entities: additions, relationships } = combine(results);
  const edits: GraphEdit[] = [];
  for (const entity of additions)
    if (!engine.graph.getEntity(entity.key))
      edits.push({ operation: "upsertEntity", entity });
  for (const relationship of relationships)
    if (!engine.graph.getRelationship(relationship))
      edits.push({ operation: "upsertRelationship", relationship });
  return edits;
}
export function commitResults(
  engine: Unravel,
  results: readonly SearchResult[],
) {
  const edits = additionEdits(engine, results);
  if (edits.length) engine.graph.batch(edits);
  return edits.length;
}
