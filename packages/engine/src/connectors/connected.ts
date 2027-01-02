import type { Configuration } from "../configuration/references.js";
import {
  identity,
  linkIdentity,
  type Entity,
  type GraphKey,
} from "../core/graph.js";
import type { Unravel } from "../index.js";
import { commitResults, prepareResults, type SearchResult } from "./search.js";

// Workspaces persist edges, not the action that originally produced them.
export function connectedGroups(
  engine: Unravel,
  config: Configuration,
  parent: GraphKey,
) {
  const { entities, relationships } = engine.graph.snapshot();
  const cards = new Map(entities.map((e) => [identity(e.key), e]));
  const groups = new Map<string, Map<string, Entity[]>>();
  const source = identity(parent);
  const incident = relationships.filter(
    (r) => identity(r.from) === source || identity(r.to) === source,
  );
  for (const [name, action] of Object.entries(
    config.entities[parent.type]?.actions ?? {},
  )) {
    const byType = new Map<string, Entity[]>(),
      seen = new Set<string>();
    for (const spec of action.map.links ?? []) {
      const side =
        spec.from === "$source"
          ? "from"
          : spec.to === "$source"
            ? "to"
            : undefined;
      if (!side) continue;
      const other = side === "from" ? "to" : "from";
      const type = action.map.entities[spec[other]]?.type;
      if (!type || !Object.keys(config.entities[type]?.actions ?? {}).length)
        continue;
      for (const edge of incident) {
        if (
          edge.key.type !== spec.type ||
          identity(edge[side]) !== source ||
          edge[other].type !== type
        )
          continue;
        const key = identity(edge[other]),
          card = cards.get(key);
        if (!card || key === source || seen.has(key)) continue;
        seen.add(key);
        const list = byType.get(type) ?? [];
        list.push(card);
        byType.set(type, list);
      }
    }
    groups.set(name, byType);
  }
  return groups;
}

export function connectedPreview(
  engine: Unravel,
  config: Configuration,
  parents: GraphKey[],
  names: string[],
) {
  const jobs = parents.flatMap((parent) =>
    names.map((name) => ({
      parent,
      preview: engine.expansion(config, parent, name).preview(),
      more: true,
    })),
  );
  const signal = AbortSignal.any(jobs.map((job) => job.preview.signal));
  const rows = new Map<string, SearchResult & { origin: GraphKey }>();
  let busy = false;
  let retry: typeof jobs | undefined;
  return {
    signal,
    cancel() {
      for (const job of jobs) job.preview.cancel();
    },
    async more() {
      signal.throwIfAborted();
      if (busy) throw new Error("Preview busy.");
      busy = true;
      try {
        // Keep successful pages on retry and append in source order regardless of latency.
        const pending = retry ?? jobs.filter((job) => job.more);
        let index = 0;
        const results = new Map<(typeof jobs)[number], SearchResult[]>();
        async function worker() {
          while (index < pending.length) {
            const job = pending[index++]!;
            signal.throwIfAborted();
            const page = await job.preview.more();
            job.more = page.hasMore;
            results.set(job, page.choices);
          }
        }
        const settled = await Promise.allSettled(
          Array.from({ length: Math.min(4, pending.length) }, worker),
        );
        signal.throwIfAborted();
        for (const job of pending) {
          for (const row of results.get(job) ?? []) {
            const link = row.relationships[0];
            const id = link
              ? "link" + linkIdentity(link)
              : "entity" + identity(row.entities[0]!.key);
            if (!rows.has(id)) rows.set(id, { ...row, origin: job.parent });
          }
        }
        const failed = pending.filter((job) => !results.has(job));
        retry = failed.length ? failed : undefined;
        for (const result of settled)
          if (result.status === "rejected") throw result.reason;
        return {
          choices: [...rows.values()],
          loaded: rows.size,
          total: undefined,
          hasMore: jobs.some((job) => job.more),
        };
      } finally {
        busy = false;
      }
    },
    async apply(indices: readonly number[], remove: readonly number[]) {
      signal.throwIfAborted();
      if (busy || remove.length) throw new Error("Invalid expansion.");
      busy = true;
      try {
        const choices = [...rows.values()];
        const selected = indices.map((i) => {
          if (!choices[i]) throw new RangeError("Invalid choice.");
          return choices[i];
        });
        const prepared = await prepareResults(
          engine,
          config,
          selected,
          signal,
          true,
        );
        signal.throwIfAborted();
        return commitResults(engine, [prepared]);
      } finally {
        busy = false;
      }
    },
  };
}
